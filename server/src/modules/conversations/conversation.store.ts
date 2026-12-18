import { newId } from '../../utils/ids.js';
import type { ConversationRecord, Message, MessageRole } from './conversation.types.js';

/**
 * IN-MEMORY data store (Phase 3 only). Everything is lost when the server restarts.
 *
 * This file is the ONLY place that knows how data is stored. In Phase 5 we replace its
 * insides with Mongoose models; services and controllers will not change.
 * (This layer is often called a "repository".)
 */
const conversations = new Map<string, ConversationRecord>();
const messagesByConversation = new Map<string, Message[]>();

const now = () => new Date().toISOString();

export const conversationStore = {
  create(userId: string, title: string): ConversationRecord {
    const timestamp = now();
    const conversation: ConversationRecord = {
      id: newId(),
      userId,
      title,
      createdAt: timestamp,
      updatedAt: timestamp,
    };
    conversations.set(conversation.id, conversation);
    messagesByConversation.set(conversation.id, []);
    return conversation;
  },

  /** Newest activity first, like every chat app. */
  listByUser(userId: string): ConversationRecord[] {
    return [...conversations.values()]
      .filter((c) => c.userId === userId)
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  },

  findById(id: string): ConversationRecord | undefined {
    return conversations.get(id);
  },

  update(id: string, changes: Partial<Pick<ConversationRecord, 'title'>>): void {
    const conversation = conversations.get(id);
    if (!conversation) return;
    Object.assign(conversation, changes, { updatedAt: now() });
  },

  delete(id: string): void {
    conversations.delete(id);
    messagesByConversation.delete(id);
  },

  addMessage(conversationId: string, role: MessageRole, content: string): Message {
    const message: Message = { id: newId(), conversationId, role, content, createdAt: now() };
    messagesByConversation.get(conversationId)?.push(message);
    return message;
  },

  listMessages(conversationId: string): Message[] {
    return [...(messagesByConversation.get(conversationId) ?? [])];
  },
};
