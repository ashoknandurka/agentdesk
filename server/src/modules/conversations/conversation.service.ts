import { AppError } from '../../utils/AppError.js';
import { conversationStore } from './conversation.store.js';
import type { Conversation, ConversationRecord, Message } from './conversation.types.js';

/**
 * Business rules for conversations. Every function takes the CURRENT user's id
 * and only ever touches that user's data.
 */
export const DEFAULT_TITLE = 'New conversation';

/** Strip internal fields before data leaves the server. */
export const toPublicConversation = ({
  userId: _userId,
  ...conversation
}: ConversationRecord): Conversation => conversation;

/**
 * Loads a conversation and checks ownership in one place.
 * Someone else's conversation returns 404 (not 403), so we don't even reveal that it exists.
 */
export function getOwnedConversation(userId: string, conversationId: string): ConversationRecord {
  const conversation = conversationStore.findById(conversationId);
  if (!conversation || conversation.userId !== userId) {
    throw AppError.notFound('Conversation not found');
  }
  return conversation;
}

export const conversationService = {
  create(userId: string): Conversation {
    return toPublicConversation(conversationStore.create(userId, DEFAULT_TITLE));
  },

  list(userId: string): Conversation[] {
    return conversationStore.listByUser(userId).map(toPublicConversation);
  },

  getWithMessages(
    userId: string,
    conversationId: string,
  ): { conversation: Conversation; messages: Message[] } {
    const conversation = getOwnedConversation(userId, conversationId);
    return {
      conversation: toPublicConversation(conversation),
      messages: conversationStore.listMessages(conversationId),
    };
  },

  remove(userId: string, conversationId: string): void {
    getOwnedConversation(userId, conversationId);
    conversationStore.delete(conversationId);
  },
};
