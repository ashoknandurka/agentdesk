import { AIMessage, RemoveMessage } from '@langchain/core/messages';
import type { LangGraphRunnableConfig } from '@langchain/langgraph';
import { logger } from '../../../config/logger.js';
import { ticketService } from '../../../modules/tickets/ticket.service.js';
import { getToolContext } from '../../tools/toolkit.js';
import type { SupportStateType, SupportStateUpdate } from '../state.js';

/**
 * NODE: a cheap, deterministic check of the agent's final reply BEFORE the customer sees it.
 *
 * LLMs copy patterns. After one real ticket ("TKT-100001") appeared in a conversation,
 * the model once answered a later request with "I've created ticket TKT-100002" without
 * calling the tool, so the ticket did not exist. A prompt makes this rarer; only code
 * can make it impossible.
 *
 * Rule: every ticket number in the reply must belong to a REAL ticket of this customer,
 * checked in the database (not in the chat text, which can itself contain an earlier
 * invented number). If not, the draft is removed and the agent gets ONE retry with a correction.
 * If it fails again, a safe fixed reply is used instead.
 */

const TICKET_NUMBER = /TKT-\d{6}/g;
const MAX_RETRIES = 1;

export async function verifyReply(
  state: SupportStateType,
  config: LangGraphRunnableConfig,
): Promise<SupportStateUpdate> {
  const reply = state.messages.at(-1);
  if (!reply || !AIMessage.isInstance(reply)) return {};

  const mentioned = new Set(reply.text.match(TICKET_NUMBER) ?? []);
  if (mentioned.size === 0) return { correction: null };

  const { userId } = getToolContext(config);
  const known = new Set((await ticketService.listMine(userId)).map((t) => t.ticketNumber));
  const invented = [...mentioned].filter((ticket) => !known.has(ticket));
  if (invented.length === 0) return { correction: null };

  logger.warn(
    { invented, attempt: state.verifyAttempts + 1 },
    'Reply mentioned a ticket that does not exist',
  );
  const removeDraft = reply.id ? [new RemoveMessage({ id: reply.id })] : [];

  if (state.verifyAttempts >= MAX_RETRIES) {
    return {
      messages: [
        ...removeDraft,
        new AIMessage(
          "I'm sorry, something went wrong on my side. Could you tell me briefly what you need help with, so I can pass it to our support team?",
        ),
      ],
      replyModel: 'none',
      correction: null,
    };
  }

  return {
    messages: removeDraft,
    verifyAttempts: state.verifyAttempts + 1,
    correction: `Your previous draft mentioned ticket ${invented.join(', ')}, which does not exist: no tool created it. Never mention a ticket number unless create_support_ticket returned it in this conversation. If the customer needs a ticket, call create_support_ticket now.`,
  };
}

/** CONDITIONAL EDGE after verifyReply: retry the agent if a correction was issued. */
export const routeAfterVerify = (state: SupportStateType): 'supportAgent' | '__end__' =>
  state.correction ? 'supportAgent' : '__end__';
