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
 *   2. save the user's message
 *   3. generate the assistant's reply from the full history
 *   4. save the reply
 * Returns both saved messages (with the server's ids and timestamps) and the updated
 * conversation (its title may have changed), so the UI never has to guess.
 */
export async function sendMessage(
  userId: string,
  conversationId: string,
  text: string,
): Promise<{ userMessage: Message; assistantMessage: Message; conversation: Conversation }> {
  const conversation = getOwnedConversation(userId, conversationId);

  const userMessage = conversationStore.addMessage(conversationId, 'user', text);

  // The first message becomes the conversation title (shown in the sidebar).
  if (conversation.title === DEFAULT_TITLE) {
    conversationStore.update(conversationId, { title: titleFrom(text) });
  }

  const history = conversationStore.listMessages(conversationId);
  const replyText = await generateReply(history);

  const assistantMessage = conversationStore.addMessage(conversationId, 'assistant', replyText);
  conversationStore.update(conversationId, {}); // bump updatedAt so it moves to the top

  // Read it again so we return the latest title and updatedAt.
  const updated = toPublicConversation(getOwnedConversation(userId, conversationId));
  return { userMessage, assistantMessage, conversation: updated };
}
