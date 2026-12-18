import { generateReply } from '../../ai/responder.js';
import { conversationStore } from '../conversations/conversation.store.js';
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
 *   2. ask the LLM for a reply, using the saved history + the new message
 *   3. only if that worked, save BOTH messages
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
  const conversation = getOwnedConversation(userId, conversationId);

  const history = conversationStore.listMessages(conversationId);
  const replyText = await generateReply([...history, { role: 'user', content: text }]);

  const userMessage = conversationStore.addMessage(conversationId, 'user', text);
  const assistantMessage = conversationStore.addMessage(conversationId, 'assistant', replyText);

  // The first message becomes the conversation title (shown in the sidebar).
  // update() also bumps updatedAt, which moves the conversation to the top of the list.
  conversationStore.update(
    conversationId,
    conversation.title === DEFAULT_TITLE ? { title: titleFrom(text) } : {},
  );

  // Read it again so we return the latest title and updatedAt.
  const updated = toPublicConversation(getOwnedConversation(userId, conversationId));
  return { userMessage, assistantMessage, conversation: updated };
}
