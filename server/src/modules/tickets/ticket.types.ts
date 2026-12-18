export const TICKET_CATEGORIES = [
  'order',
  'delivery',
  'return',
  'cancellation',
  'payment',
  'account',
  'other',
] as const;
export type TicketCategory = (typeof TICKET_CATEGORIES)[number];

export const TICKET_PRIORITIES = ['low', 'normal', 'high', 'urgent'] as const;
export type TicketPriority = (typeof TICKET_PRIORITIES)[number];

export const TICKET_STATUSES = [
  'open',
  'in_progress',
  'waiting_on_customer',
  'resolved',
  'closed',
] as const;
export type TicketStatus = (typeof TICKET_STATUSES)[number];
/** Tickets a human still has to work on. */
export const OPEN_TICKET_STATUSES: readonly TicketStatus[] = [
  'open',
  'in_progress',
  'waiting_on_customer',
];

export type TicketCreator = 'ai_assistant' | 'customer' | 'agent';

/** One line of the ticket's audit trail: who did what, when. */
export type TicketEventType = 'created' | 'assigned' | 'status_changed' | 'replied' | 'handed_back';
export interface TicketEvent {
  type: TicketEventType;
  /** Display name of who did it ("AI assistant" for the assistant). */
  by: string;
  detail?: string;
  at: string;
}

export interface SupportTicket {
  ticketNumber: string;
  category: TicketCategory;
  priority: TicketPriority;
  status: TicketStatus;
  subject: string;
  description: string;
  orderNumber?: string;
  conversationId?: string;
  createdBy: TicketCreator;
  /** The support agent working on it. */
  assignedTo?: { id: string; name: string };
  resolvedAt?: string;
  createdAt: string;
  updatedAt: string;
}
