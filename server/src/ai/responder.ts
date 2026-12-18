import { AIMessage, HumanMessage, type BaseMessage } from '@langchain/core/messages';
import { env } from '../config/env.js';
import { logger } from '../config/logger.js';
import type { MessageMetadata, MessageRole } from '../modules/conversations/conversation.types.js';
import { AppError } from '../utils/AppError.js';
import { getSupportGraph } from './graph/supportGraph.js';

/** The minimum the agent needs from each previous message. */
export interface ChatTurn {
  role: MessageRole;
  content: string;
}

export interface GeneratedReply {
  text: string;
  metadata: MessageMetadata;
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
export async function generateReply(history: ChatTurn[]): Promise<GeneratedReply> {
  const startedAt = Date.now();

  try {
    const result = await getSupportGraph().invoke({ messages: toGraphMessages(history) });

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
    };
    logger.info(metadata, 'Agent reply generated');

    return { text: reply.text.trim(), metadata };
  } catch (error) {
    logger.error({ err: error, latencyMs: Date.now() - startedAt }, 'Agent run failed');
    throw AppError.serviceUnavailable(
      'AI_UNAVAILABLE',
      'Our assistant is temporarily unavailable. Please try again in a moment.',
      error,
    );
  }
}
