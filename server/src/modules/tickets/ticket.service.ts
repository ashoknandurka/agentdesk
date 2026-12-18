import { getOwnedConversation } from '../conversations/conversation.service.js';
import { orderService } from '../orders/order.service.js';
import { nextTicketNumber, TicketModel, type TicketDoc } from './ticket.model.js';
import {
  OPEN_TICKET_STATUSES,
  type SupportTicket,
  type TicketCategory,
  type TicketCreator,
  type TicketPriority,
} from './ticket.types.js';

export function toTicket(doc: TicketDoc): SupportTicket {
  return {
    ticketNumber: doc.ticketNumber,
    category: doc.category,
    priority: doc.priority,
    status: doc.status,
    subject: doc.subject,
    description: doc.description,
    ...(doc.orderNumber ? { orderNumber: doc.orderNumber } : {}),
    ...(doc.conversationId ? { conversationId: doc.conversationId.toString() } : {}),
    createdBy: doc.createdBy,
    ...(doc.assignedTo
      ? { assignedTo: { id: doc.assignedTo.toString(), name: doc.assignedToName ?? 'Agent' } }
      : {}),
    ...(doc.resolvedAt ? { resolvedAt: doc.resolvedAt.toISOString() } : {}),
    createdAt: doc.createdAt.toISOString(),
    updatedAt: doc.updatedAt.toISOString(),
  };
}

/** Business rule: the CATEGORY decides the priority, not whoever creates the ticket. */
const PRIORITY_BY_CATEGORY: Record<TicketCategory, TicketPriority> = {
  payment: 'high', // money taken without the expected result
  delivery: 'normal',
  order: 'normal',
  return: 'normal',
  cancellation: 'normal',
  account: 'normal',
  other: 'low',
};

export interface CreateTicketInput {
  userId: string;
  conversationId?: string;
  orderNumber?: string;
  category: TicketCategory;
  subject: string;
  description: string;
  createdBy: TicketCreator;
}

export const ticketService = {
  /**
   * Creates a support ticket, or returns the open one that already exists for the same
   * issue (so a retry, an over-eager assistant, or the same complaint in a new chat can't
   * flood the support team with duplicates).
   */
  async create(input: CreateTicketInput): Promise<{ ticket: SupportTicket; created: boolean }> {
    // Ownership: you can only attach YOUR conversation and YOUR order (404 otherwise).
    if (input.conversationId) await getOwnedConversation(input.userId, input.conversationId);
    const orderNumber = input.orderNumber
      ? (await orderService.getOrder(input.userId, input.orderNumber)).orderNumber
      : undefined;

    // Same issue = same category AND (same conversation OR same order), still open.
    const sameIssue = [
      ...(input.conversationId ? [{ conversationId: input.conversationId }] : []),
      ...(orderNumber ? [{ orderNumber }] : []),
    ];
    if (sameIssue.length > 0) {
      const existing = await TicketModel.findOne({
        userId: input.userId,
        category: input.category,
        status: { $in: OPEN_TICKET_STATUSES },
        $or: sameIssue,
      }).lean<TicketDoc>();
      if (existing) return { ticket: toTicket(existing), created: false };
    }

    const doc = await TicketModel.create({
      ticketNumber: await nextTicketNumber(),
      userId: input.userId,
      conversationId: input.conversationId,
      orderNumber,
      category: input.category,
      priority: PRIORITY_BY_CATEGORY[input.category],
      subject: input.subject,
      description: input.description,
      createdBy: input.createdBy,
      history: [
        {
          type: 'created',
          byName: input.createdBy === 'ai_assistant' ? 'AI assistant' : 'Customer',
          ...(input.createdBy === 'customer' ? { byUserId: input.userId } : {}),
          at: new Date(),
        },
      ],
    });

    return { ticket: toTicket(doc.toObject()), created: true };
  },

  async listMine(userId: string): Promise<SupportTicket[]> {
    const docs = await TicketModel.find({ userId })
      .sort({ createdAt: -1 })
      .limit(50)
      .lean<TicketDoc[]>();
    return docs.map(toTicket);
  },

  async countOpen(userId: string): Promise<number> {
    return TicketModel.countDocuments({ userId, status: { $in: OPEN_TICKET_STATUSES } });
  },
};
