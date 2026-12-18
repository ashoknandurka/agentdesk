import { getWaitingFor, resumeAgent } from '../../ai/responder.js';
import { AppError } from '../../utils/AppError.js';
import { conversationRepository } from '../conversations/conversation.repository.js';
import type { Message } from '../conversations/conversation.types.js';
import { ticketService } from '../tickets/ticket.service.js';

/**
 * What a HUMAN SUPPORT AGENT does with an escalated conversation.
 * Phase 11 puts a dashboard (with agent login) in front of these functions; until then,
 * `npm run support:agent` calls them from the terminal.
 */

async function loadTicketConversation(ticketNumber: string) {
  const ticket = await ticketService.findByNumber(ticketNumber);
  if (!ticket) throw AppError.notFound(`Ticket ${ticketNumber} not found`);
  if (!ticket.conversationId) {
    throw new AppError(409, 'NO_CONVERSATION', `Ticket ${ticketNumber} has no chat conversation`);
  }
  const conversation = await conversationRepository.findById(ticket.conversationId);
  if (!conversation) throw AppError.notFound('The ticket’s conversation no longer exists');
  return { ticket, conversation };
}

/** The agent writes to the customer. The AI stays paused; the graph is not touched. */
export async function postAgentReply(ticketNumber: string, content: string): Promise<Message> {
  const { ticket, conversation } = await loadTicketConversation(ticketNumber);
  if (ticket.status === 'open') await ticketService.setStatus(ticketNumber, 'in_progress');
  return conversationRepository.saveMessage({
    conversationId: conversation.id,
    role: 'agent',
    content,
  });
}

/**
 * The agent is done: resolve the ticket and give the conversation back to the assistant.
 * This RESUMES the graph paused in humanHandoff, passing what was said in the meantime,
 * so the assistant's memory includes the human part of the conversation.
 */
export async function handBackToAssistant(ticketNumber: string, note?: string): Promise<Message> {
  const { conversation } = await loadTicketConversation(ticketNumber);
  const context = { userId: conversation.userId, conversationId: conversation.id };

  const waitingFor = await getWaitingFor(context);
  if (waitingFor?.type !== 'human_handoff' || waitingFor.ticketNumber !== ticketNumber) {
    throw new AppError(
      409,
      'NOT_WAITING',
      `The assistant is not waiting on ticket ${ticketNumber}`,
    );
  }

  const since = new Date(conversation.escalatedAt ?? conversation.updatedAt);
  const transcript = (await conversationRepository.listMessagesSince(conversation.id, since)).map(
    (m) => ({
      role: m.role === 'agent' ? ('agent' as const) : ('user' as const),
      content: m.content,
    }),
  );

  const turn = await resumeAgent({ transcript, ...(note ? { note } : {}) }, context);
  const message = await conversationRepository.saveMessage({
    conversationId: conversation.id,
    role: 'assistant',
    content: turn.text,
    metadata: turn.metadata,
  });
  await ticketService.setStatus(ticketNumber, 'resolved');
  await conversationRepository.setStatus(conversation.id, 'active');
  return message;
}
