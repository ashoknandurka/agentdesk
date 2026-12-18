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
  createdAt: string;
  updatedAt: string;
}
