import { AIMessage, HumanMessage, SystemMessage, type BaseMessage } from '@langchain/core/messages';
import { env } from '../config/env.js';
import { logger } from '../config/logger.js';
import type { MessageMetadata, MessageRole } from '../modules/conversations/conversation.types.js';
import { AppError } from '../utils/AppError.js';
import { getChatModel } from './llm/chatModel.js';
import { buildSupportSystemPrompt } from './prompts/supportAssistant.js';

/** The minimum the model needs from each previous message. */
export interface ChatTurn {
  role: MessageRole;
  content: string;
}

/**
 * Short-term memory: the model is stateless, so every call re-sends the conversation.
 * We send only the most recent turns (CHAT_HISTORY_LIMIT) to keep requests small, fast,
 * and inside free-tier quotas. The history must start with a customer message.
 */
export function buildPrompt(history: ChatTurn[]): BaseMessage[] {
  const recent = history.slice(-env.CHAT_HISTORY_LIMIT);
  const firstUserIndex = recent.findIndex((turn) => turn.role === 'user');
  const window = firstUserIndex === -1 ? [] : recent.slice(firstUserIndex);

  return [
    new SystemMessage(buildSupportSystemPrompt(env.COMPANY_NAME)),
    ...window.map((turn) =>
      turn.role === 'user' ? new HumanMessage(turn.content) : new AIMessage(turn.content),
    ),
  ];
}

export interface GeneratedReply {
  text: string;
  metadata: MessageMetadata;
}

/**
 * Asks the LLM for the assistant's next reply.
 * `history` ends with the customer's newest message.
 */
export async function generateReply(history: ChatTurn[]): Promise<GeneratedReply> {
  const messages = buildPrompt(history);
  const startedAt = Date.now();

  try {
    const response = await getChatModel().invoke(messages);
    const text = response.text.trim();

    // Token usage is how providers measure (and bill) work. We log it and store it on the
    // message, so we can spot expensive requests and stay inside free-tier limits.
    const metadata: MessageMetadata = {
      // The model that actually answered (with fallbacks, not always LLM_MODEL).
      model: String(response.response_metadata?.model ?? 'unknown'),
      latencyMs: Date.now() - startedAt,
      inputTokens: response.usage_metadata?.input_tokens,
      outputTokens: response.usage_metadata?.output_tokens,
    };
    logger.info({ ...metadata, promptMessages: messages.length }, 'LLM reply generated');

    if (!text) throw new Error('The model returned an empty reply');
    return { text, metadata };
  } catch (error) {
    logger.error({ err: error, latencyMs: Date.now() - startedAt }, 'LLM call failed');
    throw AppError.serviceUnavailable(
      'AI_UNAVAILABLE',
      'Our assistant is temporarily unavailable. Please try again in a moment.',
      error,
    );
  }
}
