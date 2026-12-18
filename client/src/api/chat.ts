import type { Conversation, Message } from '../types/chat';
import { api } from './client';

export interface SendMessageResponse {
  userMessage: Message;
  assistantMessage: Message;
  conversation: Conversation;
}

export async function sendMessage(
  conversationId: string,
  message: string,
): Promise<SendMessageResponse> {
  const { data } = await api.post<SendMessageResponse>(`/chat/${conversationId}`, { message });
  return data;
}
