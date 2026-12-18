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

// ---------- Everything else ----------

export function generalReply(state: SupportStateType) {
  const situation =
    state.intent === 'UNSUPPORTED'
      ? 'The request is unrelated to this store. Politely say you can only help with questions about shopping with us (orders, returns, refunds, payments, products).'
      : 'Greet the customer or answer their general support question. If it is unclear what they need, ask one short clarifying question.';
  return llmReply(state, situation);
}
