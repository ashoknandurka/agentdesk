/**
 * The shapes the API sends us (the "API contract").
 * They mirror server/src/modules/conversations/conversation.types.ts.
 */
export type MessageRole = 'user' | 'assistant';
export type ConversationStatus = 'active' | 'escalated' | 'closed';

export interface Message {
  id: string;
  conversationId: string;
  role: MessageRole;
  content: string;
  /** Assistant messages: intent detected by the agent (we display it in development only). */
  intent?: string;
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
