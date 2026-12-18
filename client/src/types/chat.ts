/**
 * The shapes the API sends us (the "API contract").
 * They mirror server/src/modules/conversations/conversation.types.ts.
 */
/** 'agent' = a human support agent; 'assistant' = the AI. */
export type MessageRole = 'user' | 'assistant' | 'agent';
export type ConversationStatus = 'active' | 'escalated' | 'closed';

/** A policy document (page) an assistant answer was based on. */
export interface Source {
  documentId: string;
  title: string;
  fileName: string;
  page?: number;
}

/**
 * An action the assistant proposed but did NOT perform (e.g. cancel an order).
 * The customer confirms or declines with a button; the backend then acts.
 */
export type ActionStatus = 'pending' | 'confirmed' | 'declined' | 'failed' | 'expired';
export interface MessageAction {
  type: 'cancel_order';
  orderNumber: string;
  summary: string;
  status: ActionStatus;
}
export type ActionDecision = 'confirm' | 'decline';

export interface Message {
  id: string;
  conversationId: string;
  role: MessageRole;
  content: string;
  /** Assistant messages: intent detected by the agent (we display it in development only). */
  intent?: string;
  /** Assistant messages: policy documents the answer came from. */
  sources?: Source[];
  /** Assistant messages: an action waiting for the customer's confirmation. */
  action?: MessageAction;
  /** Assistant messages: tools the agent used (we display them in development only). */
  toolsUsed?: string[];
  /** Human-agent messages: the agent's first name. */
  authorName?: string;
  createdAt: string;
}

export interface Conversation {
  id: string;
  title: string;
  status: ConversationStatus;
  createdAt: string;
  updatedAt: string;
}

/** A message in the UI may still be on its way to the server. */
export interface UiMessage extends Message {
  pending?: boolean;
}
