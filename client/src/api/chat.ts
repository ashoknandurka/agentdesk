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
  const { data } = await api.post<SendMessageResponse>(
    `/chat/${conversationId}`,
    { message },
    // AI replies can be slow (the server may try a fallback model), so allow more time
    // than the default 30s.
    { timeout: 60_000 },
  );
  return data;
}
