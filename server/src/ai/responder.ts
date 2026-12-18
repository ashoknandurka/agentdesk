import { AIMessage, HumanMessage, ToolMessage, type BaseMessage } from '@langchain/core/messages';
import { Command, INTERRUPT, isInterrupted } from '@langchain/langgraph';
import { env } from '../config/env.js';
import { logger } from '../config/logger.js';
import type {
  MessageMetadata,
  MessageRole,
  MessageSource,
  ToolCallRecord,
} from '../modules/conversations/conversation.types.js';
import { AppError } from '../utils/AppError.js';
import { getCheckpointer } from './graph/checkpointer.js';
import type { AgentInterrupt, ConfirmActionResume, HandoffResume } from './graph/interrupts.js';
import type { SupportStateType } from './graph/state.js';
import { getSupportGraph } from './graph/supportGraph.js';
import { NO_USAGE, type LlmUsage } from './llm/usage.js';
import type { ToolArtifact } from './tools/toolkit.js';

/**
 * The bridge between the app and the LangGraph agent.
 *
 * Every conversation is a THREAD (thread_id = conversationId). The checkpointer keeps
 * the agent's state per thread, so a turn only sends the NEW customer message; the
 * agent already remembers the rest. A run can end in two ways:
 *  - finished: the reply is ready;
 *  - paused at an interrupt: the reply is ready AND the graph waits for a human
 *    (the customer's confirmation, or a support agent). `resumeAgent` continues it.
 */

/** The minimum the agent needs from each previous message. */
export interface ChatTurn {
  role: MessageRole;
  content: string;
}

/** Who is asking. Comes from the server (auth), never from the model. */
export interface AgentContext {
  userId: string;
  conversationId: string;
}

export interface AgentTurnResult {
  text: string;
  metadata: MessageMetadata;
  /** Knowledge-base passages the answer was based on (empty if none). */
  sources: MessageSource[];
  /** What the graph is now waiting for, if it paused. */
  waitingFor: AgentInterrupt | null;
  /** After resuming a confirmation: what happened to the action. */
  actionResult: SupportStateType['actionResult'];
}

function threadConfig(context: AgentContext) {
  return {
    // thread_id selects the saved state; userId/conversationId are read by the tools.
    configurable: { thread_id: context.conversationId, ...context },
    // Caps the number of steps in one run: a loop guard on top of MAX_TOOL_ROUNDS.
    recursionLimit: 40,
    // Save the state when the run ends or pauses, not after every step: fewer writes,
    // and a run that crashes halfway leaves no half-finished turn behind.
    durability: 'exit' as const,
  };
}

/** Builds the agent's memory from our own `messages` collection (first run of a thread). */
export function toGraphMessages(history: ChatTurn[]): BaseMessage[] {
  const recent = history.slice(-env.CHAT_HISTORY_LIMIT);
  const firstUserIndex = recent.findIndex((turn) => turn.role === 'user');
  const window = firstUserIndex === -1 ? [] : recent.slice(firstUserIndex);
  return window.map((turn) => {
    if (turn.role === 'user') return new HumanMessage(turn.content);
    if (turn.role === 'agent') return new AIMessage(`[Human support agent] ${turn.content}`);
    return new AIMessage(turn.content);
  });
}

/** Is this conversation's graph paused, and for what? */
export async function getWaitingFor(context: AgentContext): Promise<AgentInterrupt | null> {
  const snapshot = await getSupportGraph().getState(threadConfig(context));
  const pending = snapshot.tasks.flatMap((task) => task.interrupts);
  return (pending[0]?.value as AgentInterrupt | undefined) ?? null;
}

/** One source per document page, in relevance order, at most 3. */
function toSources(chunks: MessageSource[]): MessageSource[] {
  const seen = new Set<string>();
  const sources: MessageSource[] = [];
  for (const { documentId, title, fileName, page } of chunks) {
    const key = `${documentId}:${page ?? ''}`;
    if (seen.has(key)) continue;
    seen.add(key);
    sources.push({ documentId, title, fileName, ...(page ? { page } : {}) });
  }
  return sources.slice(0, 3);
}

const minusUsage = (after: LlmUsage, before: LlmUsage): LlmUsage => ({
  calls: after.calls - before.calls,
  inputTokens: after.inputTokens - before.inputTokens,
  outputTokens: after.outputTokens - before.outputTokens,
});

/** Runs the graph once (new turn or resume) and describes what happened. */
async function run(
  input: { messages: BaseMessage[] } | Command,
  context: AgentContext,
  kind: 'turn' | 'resume',
): Promise<AgentTurnResult> {
  const startedAt = Date.now();
  const graph = getSupportGraph();
  const config = threadConfig(context);

  try {
    const before = (await graph.getState(config)).values as Partial<SupportStateType>;
    const knownIds = new Set((before.messages ?? []).map((m) => m.id));

    const result = await graph.invoke(input, config);

    // Messages added by THIS run (the state also holds earlier turns).
    const added = result.messages.filter((m) => !m.id || !knownIds.has(m.id));
    const reply = added.findLast(
      (m) => AIMessage.isInstance(m) && !m.tool_calls?.length && m.text.trim(),
    );
    if (!reply) throw new Error('The support graph finished without an assistant reply');

    const toolCalls: ToolCallRecord[] = added.filter(ToolMessage.isInstance).map((m) => ({
      name: m.name ?? 'unknown',
      ok: (m.artifact as ToolArtifact | undefined)?.ok ?? m.status !== 'error',
    }));
    const usage = minusUsage(result.usage, before.usage ?? NO_USAGE);
    const waitingFor = isInterrupted<AgentInterrupt>(result)
      ? (result[INTERRUPT][0]?.value ?? null)
      : null;

    const metadata: MessageMetadata = {
      model: usage.calls > 0 ? result.replyModel : 'none',
      latencyMs: Date.now() - startedAt,
      inputTokens: usage.inputTokens,
      outputTokens: usage.outputTokens,
      llmCalls: usage.calls,
      intent: result.intent ?? undefined,
      orderId: result.orderId ?? undefined,
      ...(toolCalls.length ? { toolCalls } : {}),
    };
    logger.info({ ...metadata, kind, waitingFor: waitingFor?.type }, 'Agent run finished');

    // Only show sources when the model actually wrote an answer from them in this turn.
    const sources =
      kind === 'turn' && result.replyModel !== 'none' ? toSources(result.retrievedChunks) : [];
    return {
      text: reply.text.trim(),
      metadata,
      sources,
      waitingFor,
      actionResult: result.actionResult,
    };
  } catch (error) {
    logger.error({ err: error, kind, latencyMs: Date.now() - startedAt }, 'Agent run failed');
    if (error instanceof AppError) throw error;
    throw AppError.serviceUnavailable(
      'AI_UNAVAILABLE',
      'Our assistant is temporarily unavailable. Please try again in a moment.',
      error,
    );
  }
}

/**
 * A new customer message. `history` (from our messages collection) is only used when
 * the thread has no saved state yet: conversations from before checkpointing, or
 * whose checkpoint expired.
 */
export async function runAgentTurn(
  text: string,
  history: ChatTurn[],
  context: AgentContext,
): Promise<AgentTurnResult> {
  const snapshot = await getSupportGraph().getState(threadConfig(context));
  const remembers = ((snapshot.values as Partial<SupportStateType>).messages?.length ?? 0) > 0;
  const messages = remembers
    ? [new HumanMessage(text)]
    : toGraphMessages([...history, { role: 'user', content: text }]);
  return run({ messages }, context, 'turn');
}

/** Continue a paused graph with a human's answer. */
export function resumeAgent(
  value: ConfirmActionResume | HandoffResume,
  context: AgentContext,
): Promise<AgentTurnResult> {
  return run(new Command({ resume: value }), context, 'resume');
}

/** Forget a conversation's saved agent state (when the conversation is deleted). */
export async function deleteAgentThread(conversationId: string): Promise<void> {
  await getCheckpointer().deleteThread(conversationId);
}
