import type { ActionDecision, Conversation, Message } from '../types/chat';
import { api } from './client';

export interface SendMessageResponse {
  userMessage: Message;
  /** null while a human support agent handles the conversation (the AI stays quiet). */
  assistantMessage: Message | null;
  conversation: Conversation;
}

export async function sendMessage(
  conversationId: string,
  message: string,
): Promise<SendMessageResponse> {
  const { data } = await api.post<SendMessageResponse>(
    `/chat/${conversationId}`,
    { message },
    // AI replies can be slow (the server may try a fallback model), so allow more time
    // than the default 30s.
    { timeout: 60_000 },
  );
  return data;
}

export interface ActionResponse {
  /** The message that carried the buttons, with its new action status. */
  actionMessage: Message;
  /** The assistant's outcome message (written by the backend from the real result). */
  assistantMessage: Message;
  conversation: Conversation;
}

/** The customer's answer to an action the assistant proposed. */
export async function respondToAction(
  conversationId: string,
  messageId: string,
  decision: ActionDecision,
): Promise<ActionResponse> {
  const { data } = await api.post<ActionResponse>(`/chat/${conversationId}/actions/${messageId}`, {
    decision,
  });
  return data;
}
