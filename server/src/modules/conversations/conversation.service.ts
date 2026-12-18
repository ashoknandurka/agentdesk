import { deleteAgentThread } from '../../ai/responder.js';
import { AppError } from '../../utils/AppError.js';
import { conversationRepository } from './conversation.repository.js';
import type { Conversation, ConversationRecord, Message } from './conversation.types.js';

/**
 * Business rules for conversations. Every function takes the CURRENT user's id
 * and only ever touches that user's data.
 */
export const DEFAULT_TITLE = 'New conversation';

/** The chat window shows at most this many recent messages (pagination can come later). */
const MAX_MESSAGES_RETURNED = 200;

/** Strip internal fields before data leaves the server. */
export const toPublicConversation = ({
  userId: _userId,
  ...conversation
}: ConversationRecord): Conversation => conversation;

/**
 * Loads a conversation the user owns, or throws 404.
 * Someone else's conversation also returns 404 (not 403), so we don't reveal that it exists.
 */
export async function getOwnedConversation(
  userId: string,
  conversationId: string,
): Promise<ConversationRecord> {
  const conversation = await conversationRepository.findOwned(conversationId, userId);
  if (!conversation) throw AppError.notFound('Conversation not found');
  return conversation;
}

export const conversationService = {
  async create(userId: string): Promise<Conversation> {
    return toPublicConversation(await conversationRepository.create(userId, DEFAULT_TITLE));
  },

  async list(userId: string): Promise<Conversation[]> {
    return (await conversationRepository.listByUser(userId)).map(toPublicConversation);
  },

  async getWithMessages(
    userId: string,
    conversationId: string,
  ): Promise<{ conversation: Conversation; messages: Message[] }> {
    const conversation = await getOwnedConversation(userId, conversationId);
    const messages = await conversationRepository.listRecentMessages(
      conversationId,
      MAX_MESSAGES_RETURNED,
    );
    return { conversation: toPublicConversation(conversation), messages };
  },

  async remove(userId: string, conversationId: string): Promise<void> {
    const deleted = await conversationRepository.deleteOwned(conversationId, userId);
    if (!deleted) throw AppError.notFound('Conversation not found');
    // Also delete the agent's saved state (checkpoints) for this thread.
    await deleteAgentThread(conversationId);
  },
};
