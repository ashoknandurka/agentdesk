/**
 * The shapes the API sends us (the "API contract").
 * They mirror server/src/modules/conversations/conversation.types.ts.
 */
export type MessageRole = 'user' | 'assistant';
export type ConversationStatus = 'active' | 'escalated' | 'closed';

/** A policy document (page) an assistant answer was based on. */
export interface Source {
  documentId: string;
  title: string;
  fileName: string;
  page?: number;
}

export interface Message {
  id: string;
  conversationId: string;
  role: MessageRole;
  content: string;
  /** Assistant messages: intent detected by the agent (we display it in development only). */
  intent?: string;
  /** Assistant messages: policy documents the answer came from. */
  sources?: Source[];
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
