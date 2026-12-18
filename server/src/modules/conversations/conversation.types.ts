/**
 * Domain types for conversations and messages.
 * These describe what the API sends to the frontend (no internal fields like userId).
 */
export type MessageRole = 'user' | 'assistant';

export interface Message {
  id: string;
  conversationId: string;
  role: MessageRole;
  content: string;
  createdAt: string; // ISO date string: JSON has no Date type
}

export interface Conversation {
  id: string;
  title: string;
  createdAt: string;
  updatedAt: string;
}

/** Internal record: the stored conversation also knows its owner. */
export interface ConversationRecord extends Conversation {
  userId: string;
}
