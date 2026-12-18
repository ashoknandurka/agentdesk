import { AIMessage } from '@langchain/core/messages';
import { env } from '../../../config/env.js';
import { generateText } from '../../llm/generateText.js';
import { groundedAnswerSituation } from '../../prompts/knowledgeBase.js';
import { buildSupportSystemPrompt } from '../../prompts/supportAssistant.js';
import type { SupportStateType, SupportStateUpdate } from '../state.js';

/**
 * REPLY NODES: each writes the assistant's answer for one branch of the graph and
 * appends it to `messages`.
 *
 * Some call the LLM (when wording matters); some answer with fixed text (when the right
 * answer is always the same: faster, free, and fully predictable).
 * Each one is honest about what is not connected yet.
 */

/** Helper: LLM reply with the shared rules + a branch-specific situation. */
async function llmReply(state: SupportStateType, situation: string): Promise<SupportStateUpdate> {
  const prompt = buildSupportSystemPrompt(env.COMPANY_NAME, situation);
  const { text, model, usage } = await generateText(prompt, state.messages);
  return { messages: [new AIMessage(text)], replyModel: model, usage };
}

/** Helper: fixed reply, no LLM call. */
const fixedReply = (text: string): SupportStateUpdate => ({
  messages: [new AIMessage(text)],
  replyModel: 'none',
});

// ---------- FAQ: answers grounded in the knowledge base (RAG) ----------

export function faqAnswer(state: SupportStateType) {
  if (state.retrievalFailed) {
    return fixedReply(
      "I'm sorry, I can't search our policy documents right now. Please try again in a minute, or ask me to connect you with a human support agent.",
    );
  }

  // Nothing relevant found: say so honestly instead of letting the model guess.
  if (state.retrievedChunks.length === 0) {
    return fixedReply(
      "I couldn't find information about that in our store policies. Could you rephrase your question? I can also connect you with a human support agent.",
    );
  }

  return llmReply(state, groundedAnswerSituation(state.retrievedChunks));
}

// ---------- Orders (Phase 8 adds real order tools here) ----------

const ORDER_TASK: Record<string, string> = {
  ORDER_STATUS: 'check on your order',
  RETURN_REQUEST: 'look into a return',
  CANCEL_ORDER: 'look into cancelling your order',
};

export function orderSupport(state: SupportStateType) {
  const task = ORDER_TASK[state.intent ?? ''] ?? 'help with your order';

  // Without an order number there is nothing to look up: just ask. No LLM call needed.
  if (!state.orderId) {
    return fixedReply(
      `I can ${task}. Could you share your order number? It starts with "ORD", for example ORD1001.`,
    );
  }

  return llmReply(
    state,
    `The customer wants to ${task.replace('your order', 'their order')} for order ${state.orderId} (intent: ${state.intent}).
Order lookup is not connected to you yet, so you cannot see this order's status, items, or eligibility. Confirm the order number, say you cannot look it up yet, and offer to connect them with a human support agent.`,
  );
}

// ---------- Escalation (Phase 11 adds real tickets and human handoff) ----------

export function escalation(state: SupportStateType) {
  if (state.intent === 'PAYMENT_ISSUE') {
    // Use what we already know: only ask for the order number if we don't have it.
    const details = state.orderId
      ? `I've noted that this is about order ${state.orderId}. Please describe what happened (for example, the amounts and dates of the charges).`
      : 'Please share your order number and a short description of what happened (for example, charged twice).';
    return fixedReply(
      "I'm sorry about the trouble with your payment. Payment issues need to be checked by our support team. " +
        `${details} For your security, never share your full card number or CVV in this chat.`,
    );
  }
  return fixedReply(
    'I understand you would like to talk to a person. Handing over to a human agent is not available in this chat yet. ' +
      'In the meantime, tell me what you need help with, and include your order number if it is about an order.',
  );
}

// ---------- Everything else ----------

export function generalReply(state: SupportStateType) {
  const situation =
    state.intent === 'UNSUPPORTED'
      ? 'The request is unrelated to this store. Politely say you can only help with questions about shopping with us (orders, returns, refunds, payments, products).'
      : 'Greet the customer or answer their general support question. If it is unclear what they need, ask one short clarifying question.';
  return llmReply(state, situation);
}
