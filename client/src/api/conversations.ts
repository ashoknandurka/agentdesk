import type { Conversation, Message } from '../types/chat';
import { api } from './client';

export async function listConversations(): Promise<Conversation[]> {
  const { data } = await api.get<{ conversations: Conversation[] }>('/conversations');
  return data.conversations;
}

export async function createConversation(): Promise<Conversation> {
  const { data } = await api.post<{ conversation: Conversation }>('/conversations');
  return data.conversation;
}

export async function getConversation(
  id: string,
): Promise<{ conversation: Conversation; messages: Message[] }> {
  const { data } = await api.get<{ conversation: Conversation; messages: Message[] }>(
    `/conversations/${id}`,
  );
  return data;
}

export async function deleteConversation(id: string): Promise<void> {
  await api.delete(`/conversations/${id}`);
}
