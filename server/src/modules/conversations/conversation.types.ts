/**
 * Domain types for conversations and messages: what the rest of the app works with.
 * They use plain strings for ids and dates, so nothing outside the repository needs to
 * know about Mongoose documents or ObjectIds.
 */
import type { MessageSource } from './source.types.js';

export type { MessageSource };
export type MessageRole = 'user' | 'assistant';
export type ConversationStatus = 'active' | 'escalated' | 'closed';

/** Sent to the frontend. */
export interface Message {
  id: string;
  conversationId: string;
  role: MessageRole;
  content: string;
  /** Assistant messages: the intent the agent detected (shown in development builds). */
  intent?: string;
  /** Assistant messages: knowledge-base passages the answer was based on. */
  sources?: MessageSource[];
  createdAt: string; // ISO date string: JSON has no Date type
}

/** Facts about how an assistant reply was produced (stored for analysis and debugging). */
export interface MessageMetadata {
  /** Model that wrote the reply, or 'none' if a node answered without the LLM. */
  model: string;
  latencyMs: number;
  /** Totals across every LLM call in the turn (classification + reply). */
  inputTokens?: number;
  outputTokens?: number;
  llmCalls?: number;
  intent?: string;
  orderId?: string;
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
