import { generateReply } from '../../ai/responder.js';
import { env } from '../../config/env.js';
import { conversationRepository } from '../conversations/conversation.repository.js';
import {
  DEFAULT_TITLE,
  getOwnedConversation,
  toPublicConversation,
} from '../conversations/conversation.service.js';
import type { Conversation, Message } from '../conversations/conversation.types.js';

const TITLE_MAX_LENGTH = 60;

function titleFrom(text: string): string {
  const oneLine = text.replace(/\s+/g, ' ');
  return oneLine.length > TITLE_MAX_LENGTH ? oneLine.slice(0, TITLE_MAX_LENGTH - 1) + '…' : oneLine;
}

/**
 * One chat turn:
 *   1. check the conversation belongs to this user
 *   2. load the recent history from MongoDB (short-term memory for the LLM)
 *   3. ask the LLM for a reply
 *   4. only if that worked, save the whole turn in ONE transaction
 *
 * Saving after the LLM call means a failed AI call leaves no half-finished turn
 * (a question with no answer). The UI puts the text back in the input so the customer
 * can simply press Send again.
 */
export async function sendMessage(
  userId: string,
  conversationId: string,
  text: string,
): Promise<{ userMessage: Message; assistantMessage: Message; conversation: Conversation }> {
  const conversation = await getOwnedConversation(userId, conversationId);
  const receivedAt = new Date();

  // Fetch only what the model will see: the newest messages, minus one slot for the new one.
  const history = await conversationRepository.listRecentMessages(
    conversationId,
    env.CHAT_HISTORY_LIMIT - 1,
  );
  const reply = await generateReply([...history, { role: 'user', content: text }], {
    userId,
    conversationId,
  });

  const { userMessage, assistantMessage } = await conversationRepository.saveTurn({
    conversationId,
    userText: text,
    userCreatedAt: receivedAt,
    assistantText: reply.text,
    assistantMetadata: reply.metadata,
    assistantSources: reply.sources,
    assistantAction: reply.proposedAction,
    newTitle: conversation.title === DEFAULT_TITLE ? titleFrom(text) : undefined,
  });

  // Read it again so we return the latest title and updatedAt.
  const updated = toPublicConversation(await getOwnedConversation(userId, conversationId));
  return { userMessage, assistantMessage, conversation: updated };
}
