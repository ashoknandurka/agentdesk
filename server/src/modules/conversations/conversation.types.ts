/**
 * Domain types for conversations and messages: what the rest of the app works with.
 * They use plain strings for ids and dates, so nothing outside the repository needs to
 * know about Mongoose documents or ObjectIds.
 */
import type { MessageSource } from './source.types.js';

export type { MessageSource };
/** 'agent' = a HUMAN support agent (the AI assistant is 'assistant'). */
export type MessageRole = 'user' | 'assistant' | 'agent';
export type ConversationStatus = 'active' | 'escalated' | 'closed';

/**
 * An action the assistant PROPOSED but must not perform itself (e.g. cancelling an order).
 * The customer confirms or declines it with a button; only then does the backend act.
 */
export type ActionStatus = 'pending' | 'confirmed' | 'declined' | 'failed' | 'expired';
export interface MessageAction {
  type: 'cancel_order';
  orderNumber: string;
  reason?: string;
  /** What will happen, shown next to the buttons (written by our code, not the LLM). */
  summary: string;
  status: ActionStatus;
}
export type ProposedAction = Omit<MessageAction, 'status'>;

/** One tool call made while producing a reply. */
export interface ToolCallRecord {
  name: string;
  ok: boolean;
}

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
  /** Assistant messages: an action waiting for (or after) the customer's confirmation. */
  action?: MessageAction;
  /** Assistant messages: names of the tools the agent used (shown in development builds). */
  toolsUsed?: string[];
  /** Human-agent messages: the agent's FIRST name ("Arjun · Support team"). */
  authorName?: string;
  createdAt: string; // ISO date string: JSON has no Date type
}

/** Who wrote a human-agent message (stored for accountability). */
export interface MessageAuthor {
  userId: string;
  name: string;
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
  toolCalls?: ToolCallRecord[];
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
