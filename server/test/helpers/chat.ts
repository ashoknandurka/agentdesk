import type { Agent } from 'supertest';
import { expect } from 'vitest';

export async function newConversation(user: Agent): Promise<string> {
  const res = await user.post('/api/conversations').send({}).expect(201);
  return res.body.conversation.id as string;
}

/** Sends a chat message and returns the API response body. */
export async function sendChat(user: Agent, conversationId: string, message: string) {
  const res = await user.post(`/api/chat/${conversationId}`).send({ message });
  expect(res.status, JSON.stringify(res.body)).toBe(201);
  return res.body as {
    userMessage: { id: string; content: string };
    assistantMessage: null | {
      id: string;
      content: string;
      intent?: string;
      toolsUsed?: string[];
      action?: { type: string; orderNumber: string; status: string; summary: string };
    };
    conversation: { status: string };
  };
}
