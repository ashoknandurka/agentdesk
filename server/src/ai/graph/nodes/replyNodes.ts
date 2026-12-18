import { AIMessage, HumanMessage } from '@langchain/core/messages';
import { env } from '../../../config/env.js';
import { generateText } from '../../llm/generateText.js';
import { groundedAnswerSituation } from '../../prompts/knowledgeBase.js';
import { buildSupportSystemPrompt } from '../../prompts/supportAssistant.js';
import { dialogue, isHandoffNote } from '../messages.js';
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
  // Only the dialogue: old tool calls and results aren't needed here.
  const { text, model, usage } = await generateText(prompt, dialogue(state.messages));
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

// ---------- After a human support agent hands the conversation back ----------

/**
 * Writes the assistant's first message after a human support agent hands back.
 * The LLM is needed only when there is something to say:
 *  - the customer's last message is still unanswered (they asked something), or
 *  - the agent left a note (e.g. "refund approved, 5–7 days") that the customer should hear.
 * Otherwise a fixed "I'm back" message is enough: no LLM call, no cost.
 */
export async function handbackReply(state: SupportStateType): Promise<SupportStateUpdate> {
  const ticket = state.handoffTicket ?? 'your ticket';
  const lastMessage = state.messages.at(-1);
  const hasNewNote = lastMessage !== undefined && isHandoffNote(lastMessage); // added by humanHandoff
  // The note isn't part of the chat: look at the last real message before it.
  const lastSaid = dialogue(state.messages).findLast((m) => !isHandoffNote(m));
  const customerWaiting = HumanMessage.isInstance(lastSaid);

  const reply =
    customerWaiting || hasNewNote
      ? await llmReply(
          state,
          `Our human support team has just handed this conversation back to you (ticket ${ticket}). ` +
            'Start with one short sentence saying you are taking over from the support team. ' +
            "If the customer has a question the support agent's replies did not answer, answer it using what the [Human support agent] messages said or noted; if they do not cover it, say so honestly. " +
            "Otherwise, briefly pass on any information from the agent's note that the customer has not been told yet. " +
            'End by asking if there is anything else you can help with.',
        )
      : fixedReply(
          `Our support team has handed this conversation back to me (ticket ${ticket}). Is there anything else I can help you with?`,
        );
  return { ...reply, handoffTicket: null };
}

// ---------- Fallback (used by the graph's error handlers) ----------

/**
 * Reached when an AI step failed even after its retries and model fallbacks.
 * The customer gets an honest, useful answer instead of an error page.
 */
export function fallbackReply(): SupportStateUpdate {
  return {
    ...fixedReply(
      "I'm sorry, I'm having trouble answering right now. Please try again in a minute. If it's urgent, you can also reach our support team at support@agentdesk.example.",
    ),
    // A failed workflow must not leave half-finished requests behind.
    pendingAction: null,
    handoffTicket: null,
  };
}
