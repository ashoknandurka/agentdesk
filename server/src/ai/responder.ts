import { AIMessage, HumanMessage, ToolMessage, type BaseMessage } from '@langchain/core/messages';
import { env } from '../config/env.js';
import { logger } from '../config/logger.js';
import type {
  MessageMetadata,
  MessageRole,
  MessageSource,
  ProposedAction,
  ToolCallRecord,
} from '../modules/conversations/conversation.types.js';
import { AppError } from '../utils/AppError.js';
import { getSupportGraph } from './graph/supportGraph.js';
import type { ToolArtifact } from './tools/toolkit.js';

/** The minimum the agent needs from each previous message. */
export interface ChatTurn {
  role: MessageRole;
  content: string;
}

export interface GeneratedReply {
  text: string;
  metadata: MessageMetadata;
  /** Knowledge-base passages the answer was based on (empty if none). */
  sources: MessageSource[];
  /** An action the customer must confirm (e.g. cancel an order), if the agent proposed one. */
  proposedAction?: ProposedAction;
}

/** Who is asking. Comes from the server (auth), never from the model. */
export interface ReplyContext {
  userId: string;
  conversationId: string;
}

/** What the tools did during this run, read from the ToolMessages the graph added. */
function summarizeToolRun(messages: BaseMessage[]) {
  const toolCalls: ToolCallRecord[] = [];
  let proposedAction: ProposedAction | undefined;
  for (const message of messages) {
    if (!ToolMessage.isInstance(message)) continue;
    const artifact = message.artifact as ToolArtifact | undefined;
    toolCalls.push({
      name: message.name ?? 'unknown',
      ok: artifact?.ok ?? message.status !== 'error',
    });
    if (artifact?.proposedAction) proposedAction = artifact.proposedAction; // the latest wins
  }
  return { toolCalls, proposedAction };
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

/**
 * Short-term memory: the model is stateless, so every run receives the conversation.
 * We pass only the most recent turns (CHAT_HISTORY_LIMIT), starting with a customer message.
 */
export function toGraphMessages(history: ChatTurn[]): BaseMessage[] {
  const recent = history.slice(-env.CHAT_HISTORY_LIMIT);
  const firstUserIndex = recent.findIndex((turn) => turn.role === 'user');
  const window = firstUserIndex === -1 ? [] : recent.slice(firstUserIndex);
  return window.map((turn) =>
    turn.role === 'user' ? new HumanMessage(turn.content) : new AIMessage(turn.content),
  );
}

/**
 * Runs the support agent (the LangGraph workflow) for one customer message.
 * `history` ends with the customer's newest message.
 *
 * The rest of the app only sees text + metadata: it doesn't know (or care) that a graph,
 * several nodes, and several LLM calls were involved.
 */
export async function generateReply(
  history: ChatTurn[],
  context: ReplyContext,
): Promise<GeneratedReply> {
  const startedAt = Date.now();

  try {
    const input = toGraphMessages(history);
    // `configurable` is how tools learn who the customer is (see ai/tools/toolkit.ts).
    // recursionLimit caps the total number of node runs: a second loop guard.
    const result = await getSupportGraph().invoke(
      { messages: input },
      { configurable: { ...context }, recursionLimit: 20 },
    );
    const { toolCalls, proposedAction } = summarizeToolRun(result.messages.slice(input.length));

    const reply = result.messages.at(-1);
    if (!reply || reply.type !== 'ai' || !reply.text.trim()) {
      throw new Error('The support graph finished without an assistant reply');
    }

    const metadata: MessageMetadata = {
      model: result.replyModel,
      latencyMs: Date.now() - startedAt,
      inputTokens: result.usage.inputTokens,
      outputTokens: result.usage.outputTokens,
      llmCalls: result.usage.calls,
      intent: result.intent ?? undefined,
      orderId: result.orderId ?? undefined,
      ...(toolCalls.length ? { toolCalls } : {}),
    };
    logger.info(metadata, 'Agent reply generated');

    // Only show sources when the model actually wrote an answer from them.
    const sources = result.replyModel !== 'none' ? toSources(result.retrievedChunks) : [];
    return {
      text: reply.text.trim(),
      metadata,
      sources,
      ...(proposedAction ? { proposedAction } : {}),
    };
  } catch (error) {
    logger.error({ err: error, latencyMs: Date.now() - startedAt }, 'Agent run failed');
    throw AppError.serviceUnavailable(
      'AI_UNAVAILABLE',
      'Our assistant is temporarily unavailable. Please try again in a moment.',
      error,
    );
  }
}
