/**
 * Domain types for conversations and messages: what the rest of the app works with.
 * They use plain strings for ids and dates, so nothing outside the repository needs to
 * know about Mongoose documents or ObjectIds.
 */
export type MessageRole = 'user' | 'assistant';
export type ConversationStatus = 'active' | 'escalated' | 'closed';

/** Sent to the frontend. */
export interface Message {
  id: string;
  conversationId: string;
  role: MessageRole;
  content: string;
  createdAt: string; // ISO date string: JSON has no Date type
}

/** Facts about how an assistant reply was produced (stored, not sent to the UI). */
export interface MessageMetadata {
  model: string;
  latencyMs: number;
  inputTokens?: number;
  outputTokens?: number;
}

/** Sent to the frontend. */
export interface Conversation {
  id: string;
  title: string;
  status: ConversationStatus;
  createdAt: string;
  updatedAt: string;
}

/** Internal: the stored conversation also knows its owner. */
export interface ConversationRecord extends Conversation {
  userId: string;
}
