import { getWaitingFor, resumeAgent } from '../../ai/responder.js';
import { AppError } from '../../utils/AppError.js';
import { ConversationModel, type ConversationDoc } from '../conversations/conversation.model.js';
import { conversationRepository } from '../conversations/conversation.repository.js';
import type { Message } from '../conversations/conversation.types.js';
import { MessageModel } from '../conversations/message.model.js';
import { orderService } from '../orders/order.service.js';
import type { Order } from '../orders/order.types.js';
import { TicketModel, type TicketDoc } from '../tickets/ticket.model.js';
import {
  canTransition,
  FINISHED_STATUSES,
  PRIORITY_RANK,
  STATUS_TRANSITIONS,
} from '../tickets/ticket.rules.js';
import { toTicket } from '../tickets/ticket.service.js';
import {
  OPEN_TICKET_STATUSES,
  type SupportTicket,
  type TicketEvent,
  type TicketEventType,
  type TicketStatus,
} from '../tickets/ticket.types.js';
import { UserModel, type PublicUser, type UserDoc } from '../users/user.model.js';

/**
 * THE HUMAN SUPPORT DASHBOARD's backend: what a support agent can see and do.
 *
 * Unlike every customer-facing service, these functions are NOT limited to one user's
 * data: an agent works on every customer's tickets. That is exactly why the routes are
 * behind requireRole('agent', 'admin'), and why every action is written to the ticket's
 * history with the agent's name (accountability).
 */

/** The logged-in support agent (from the session cookie, never from the request body). */
export type Staff = Pick<PublicUser, 'id' | 'name'>;

export type QueueView = 'active' | 'mine' | 'done';

export interface QueueItem extends SupportTicket {
  customerName: string;
  /** The assistant is paused, waiting for a human (conversation is escalated). */
  aiPaused: boolean;
  /** The AI is paused and no human has answered the latest message yet. */
  awaitingReply: boolean;
  lastMessageAt?: string;
}

export interface TicketDetail {
  ticket: SupportTicket;
  customer: { id: string; name: string; email: string; memberSince: string };
  order: Order | null;
  conversation: { id: string; title: string; status: string } | null;
  messages: Message[];
  history: TicketEvent[];
  /** The server decides what the agent may do next; the UI just shows these options. */
  allowedStatuses: TicketStatus[];
  aiPaused: boolean;
  canReply: boolean;
  canHandBack: boolean;
}

// ---------- helpers ----------

const historyEntry = (by: Staff, type: TicketEventType, detail?: string) => ({
  type,
  byUserId: by.id,
  byName: by.name,
  ...(detail ? { detail } : {}),
  at: new Date(),
});

async function findTicket(ticketNumber: string): Promise<TicketDoc> {
  const doc = await TicketModel.findOne({ ticketNumber }).lean<TicketDoc>();
  if (!doc) throw AppError.notFound(`Ticket ${ticketNumber} not found`);
  return doc;
}

/** Is the assistant in this ticket's conversation paused, waiting for THIS ticket? */
async function isWaitingOnTicket(ticket: TicketDoc): Promise<boolean> {
  if (!ticket.conversationId) return false;
  const waitingFor = await getWaitingFor({
    userId: ticket.userId.toString(),
    conversationId: ticket.conversationId.toString(),
  });
  return waitingFor?.type === 'human_handoff' && waitingFor.ticketNumber === ticket.ticketNumber;
}

const conflict = (code: string, message: string) => new AppError(409, code, message);

// ---------- queries ----------

/**
 * The support queue. Three extra facts per ticket come from three batched queries
 * (customers, conversations, last message), not one query per ticket ("N+1" problem).
 */
async function listQueue(view: QueueView, staff: Staff): Promise<QueueItem[]> {
  const filter =
    view === 'done'
      ? { status: { $in: FINISHED_STATUSES } }
      : {
          status: { $in: OPEN_TICKET_STATUSES },
          ...(view === 'mine' ? { assignedTo: staff.id } : {}),
        };
  const tickets = await TicketModel.find(filter)
    .sort(view === 'done' ? { updatedAt: -1 } : { createdAt: 1 }) // open work: oldest first
    .limit(100)
    .lean<TicketDoc[]>();

  const conversationIds = tickets.flatMap((t) => (t.conversationId ? [t.conversationId] : []));
  const [customers, conversations, lastMessages] = await Promise.all([
    UserModel.find({ _id: { $in: tickets.map((t) => t.userId) } }, { name: 1 }).lean<UserDoc[]>(),
    ConversationModel.find({ _id: { $in: conversationIds } }, { status: 1 }).lean<
      ConversationDoc[]
    >(),
    MessageModel.aggregate<{ _id: unknown; role: string; at: Date }>([
      { $match: { conversationId: { $in: conversationIds } } },
      { $sort: { conversationId: 1, createdAt: -1 } }, // uses the { conversationId, createdAt } index
      {
        $group: { _id: '$conversationId', role: { $first: '$role' }, at: { $first: '$createdAt' } },
      },
    ]),
  ]);
  const nameById = new Map(customers.map((u) => [u._id.toString(), u.name]));
  const statusById = new Map(conversations.map((c) => [c._id.toString(), c.status]));
  const lastById = new Map(lastMessages.map((m) => [String(m._id), m]));

  const items = tickets.map((doc): QueueItem => {
    const conversationId = doc.conversationId?.toString();
    const aiPaused =
      !FINISHED_STATUSES.includes(doc.status) &&
      !!conversationId &&
      statusById.get(conversationId) === 'escalated';
    const last = conversationId ? lastById.get(conversationId) : undefined;
    return {
      ...toTicket(doc),
      customerName: nameById.get(doc.userId.toString()) ?? 'Deleted customer',
      aiPaused,
      awaitingReply: aiPaused && last?.role !== 'agent',
      ...(last ? { lastMessageAt: last.at.toISOString() } : {}),
    };
  });

  // Open work: most urgent first; within the same priority, oldest first (stable sort).
  if (view !== 'done') items.sort((a, b) => PRIORITY_RANK[a.priority] - PRIORITY_RANK[b.priority]);
  return items;
}

async function getTicketDetail(ticketNumber: string): Promise<TicketDetail> {
  const doc = await findTicket(ticketNumber);
  const userId = doc.userId.toString();
  const conversationId = doc.conversationId?.toString();

  const [customer, order, conversation, messages, aiPaused] = await Promise.all([
    UserModel.findById(userId).lean<UserDoc>(),
    // Through the customer-owned lookup: the order must belong to the ticket's customer.
    doc.orderNumber ? orderService.getOrder(userId, doc.orderNumber).catch(() => null) : null,
    conversationId ? conversationRepository.findById(conversationId) : null,
    conversationId ? conversationRepository.listRecentMessages(conversationId, 200) : [],
    isWaitingOnTicket(doc),
  ]);
  const isOpen = OPEN_TICKET_STATUSES.includes(doc.status);

  return {
    ticket: toTicket(doc),
    customer: customer
      ? {
          id: userId,
          name: customer.name,
          email: customer.email,
          memberSince: customer.createdAt.toISOString(),
        }
      : { id: userId, name: 'Deleted customer', email: '', memberSince: '' },
    order,
    conversation: conversation
      ? { id: conversation.id, title: conversation.title, status: conversation.status }
      : null,
    messages,
    history: (doc.history ?? []).map((e) => ({
      type: e.type,
      by: e.byName,
      ...(e.detail ? { detail: e.detail } : {}),
      at: e.at.toISOString(),
    })),
    // While the assistant is paused, "resolved/closed" happen ONLY via hand-back,
    // otherwise the customer would be left in a chat nobody answers.
    allowedStatuses: STATUS_TRANSITIONS[doc.status].filter(
      (s) => !(aiPaused && FINISHED_STATUSES.includes(s)),
    ),
    aiPaused,
    // Replies go into the chat, so only while a human is in charge of it.
    canReply: isOpen && aiPaused,
    canHandBack: isOpen && aiPaused,
  };
}

// ---------- actions ----------

/** "I'll take this one." Any agent can take over (e.g. when a colleague is away). */
async function assign(ticketNumber: string, staff: Staff): Promise<void> {
  const result = await TicketModel.updateOne(
    { ticketNumber, status: { $in: OPEN_TICKET_STATUSES } },
    {
      assignedTo: staff.id,
      assignedToName: staff.name,
      $push: { history: historyEntry(staff, 'assigned', `Assigned to ${staff.name}`) },
    },
  );
  if (result.matchedCount === 0) {
    await findTicket(ticketNumber); // 404 if it doesn't exist at all
    throw conflict('TICKET_FINISHED', 'Resolved or closed tickets cannot be assigned');
  }
}

async function changeStatus(ticketNumber: string, to: TicketStatus, staff: Staff): Promise<void> {
  const ticket = await findTicket(ticketNumber);
  if (!canTransition(ticket.status, to)) {
    throw conflict('INVALID_TRANSITION', `A ${ticket.status} ticket cannot be moved to ${to}`);
  }
  if (FINISHED_STATUSES.includes(to) && (await isWaitingOnTicket(ticket))) {
    throw conflict(
      'HANDBACK_REQUIRED',
      'The customer is still waiting in the chat. Hand the conversation back to the assistant to resolve it.',
    );
  }

  // OPTIMISTIC CONCURRENCY: only update if the status is still what we checked.
  // If another agent changed it in the meantime, nothing matches and we report a conflict
  // instead of silently overwriting their change.
  const result = await TicketModel.updateOne(
    { ticketNumber, status: ticket.status },
    {
      status: to,
      ...(FINISHED_STATUSES.includes(to) ? { resolvedAt: ticket.resolvedAt ?? new Date() } : {}),
      $push: { history: historyEntry(staff, 'status_changed', `${ticket.status} → ${to}`) },
    },
  );
  if (result.matchedCount === 0) {
    throw conflict('TICKET_CHANGED', 'Someone else just updated this ticket. Refresh and retry.');
  }
}

/** The agent writes to the customer. The assistant stays paused; the graph is not touched. */
async function reply(ticketNumber: string, content: string, staff: Staff): Promise<Message> {
  const ticket = await findTicket(ticketNumber);
  if (!OPEN_TICKET_STATUSES.includes(ticket.status) || !(await isWaitingOnTicket(ticket))) {
    throw conflict('CANNOT_REPLY', 'This conversation is not waiting for a support agent');
  }

  const message = await conversationRepository.saveMessage({
    conversationId: ticket.conversationId!.toString(),
    role: 'agent',
    content,
    author: { userId: staff.id, name: staff.name },
  });
  await TicketModel.updateOne(
    { ticketNumber },
    {
      // Replying means working on it; the first agent to reply owns it.
      ...(ticket.status === 'open' ? { status: 'in_progress' } : {}),
      ...(ticket.assignedTo ? {} : { assignedTo: staff.id, assignedToName: staff.name }),
      $push: { history: historyEntry(staff, 'replied') },
    },
  );
  return message;
}

/**
 * The agent is done: resolve the ticket and give the conversation back to the assistant.
 * RESUMES the graph paused in humanHandoff, passing what was said in the meantime, so the
 * assistant's memory includes the human part of the conversation.
 */
async function handBack(ticketNumber: string, staff: Staff, note?: string): Promise<Message> {
  const ticket = await findTicket(ticketNumber);
  if (!(await isWaitingOnTicket(ticket))) {
    throw conflict('NOT_WAITING', `The assistant is not waiting on ticket ${ticketNumber}`);
  }
  const conversationId = ticket.conversationId!.toString();
  const context = { userId: ticket.userId.toString(), conversationId };

  // CLAIM first (atomic): of two clicks/agents, only one moves the ticket to 'resolved',
  // so the assistant can never be resumed twice.
  const claimed = await TicketModel.updateOne(
    { ticketNumber, status: ticket.status },
    {
      status: 'resolved',
      resolvedAt: new Date(),
      ...(ticket.assignedTo ? {} : { assignedTo: staff.id, assignedToName: staff.name }),
      $push: { history: historyEntry(staff, 'handed_back', note) },
    },
  );
  if (claimed.matchedCount === 0) {
    throw conflict('TICKET_CHANGED', 'This ticket was already handed back or changed.');
  }

  try {
    const conversation = await conversationRepository.findById(conversationId);
    const since = new Date(conversation?.escalatedAt ?? ticket.createdAt);
    const transcript = (await conversationRepository.listMessagesSince(conversationId, since)).map(
      (m) => ({
        role: m.role === 'agent' ? ('agent' as const) : ('user' as const),
        content: m.content,
      }),
    );

    const turn = await resumeAgent({ transcript, ...(note ? { note } : {}) }, context);
    const message = await conversationRepository.saveMessage({
      conversationId,
      role: 'assistant',
      content: turn.text,
      metadata: turn.metadata,
    });
    await conversationRepository.setStatus(conversationId, 'active');
    return message;
  } catch (error) {
    // Undo the claim so the agent can try again (the graph is still paused).
    await TicketModel.updateOne(
      { ticketNumber, status: 'resolved' },
      { status: ticket.status, $unset: { resolvedAt: 1 }, $pop: { history: 1 } },
    );
    throw error;
  }
}

export const supportService = {
  listQueue,
  getTicketDetail,
  assign,
  changeStatus,
  reply,
  handBack,
};
