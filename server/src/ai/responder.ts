import type { Message } from '../modules/conversations/conversation.types.js';

/**
 * Produces the assistant's reply for a conversation.
 *
 * PHASE 3: a MOCK. It matches keywords and waits a little so you can see the typing
 * indicator. In Phase 4 the inside of this function becomes a real LLM call; its
 * signature (history in, text out) stays the same, so chat.service.ts doesn't change.
 *
 * Notice how fragile keyword matching is: "I'd like my money back" contains no keyword
 * below and falls through to the default. That's why Phase 6 uses an LLM to detect intent.
 */
const MOCK_DELAY_MS = 700;

const cannedReplies: { keywords: string[]; reply: string }[] = [
  {
    keywords: ['refund'],
    reply:
      'Refunds: soon I will answer this from the official refund policy document (Phase 7: RAG).',
  },
  {
    keywords: ['order', 'where', 'track'],
    reply:
      'Order tracking: soon I will look up your order with the getOrderStatus tool (Phase 8). Tip: include your order number, e.g. ORD1001.',
  },
  {
    keywords: ['cancel'],
    reply:
      'Cancellations: soon I will check whether your order can be cancelled and ask you to confirm first (Phase 9).',
  },
  {
    keywords: ['human', 'agent', 'person'],
    reply: 'Human support: soon I will create a ticket and hand you over to a person (Phase 11).',
  },
];

export async function generateReply(history: Message[]): Promise<string> {
  await new Promise((resolve) => setTimeout(resolve, MOCK_DELAY_MS));

  const lastUserMessage = history.findLast((m) => m.role === 'user')?.content ?? '';
  const text = lastUserMessage.toLowerCase();

  const match = cannedReplies.find(({ keywords }) => keywords.some((k) => text.includes(k)));
  if (match) return `🤖 (mock) ${match.reply}`;

  return `🤖 (mock) You said: "${lastUserMessage}". A real AI model will answer in Phase 4.`;
}
