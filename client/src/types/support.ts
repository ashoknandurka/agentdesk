/** Shapes of /api/support (mirror server/src/modules/support/support.service.ts). */
import type { Message } from './chat';

export type TicketStatus = 'open' | 'in_progress' | 'waiting_on_customer' | 'resolved' | 'closed';
export type TicketPriority = 'low' | 'normal' | 'high' | 'urgent';
export type QueueView = 'active' | 'mine' | 'done';

export interface SupportTicket {
  ticketNumber: string;
  category: string;
  priority: TicketPriority;
  status: TicketStatus;
  subject: string;
  description: string;
  orderNumber?: string;
  conversationId?: string;
  createdBy: 'ai_assistant' | 'customer' | 'agent';
  assignedTo?: { id: string; name: string };
  resolvedAt?: string;
  createdAt: string;
  updatedAt: string;
}

export interface QueueItem extends SupportTicket {
  customerName: string;
  aiPaused: boolean;
  awaitingReply: boolean;
  lastMessageAt?: string;
}

export interface TicketEvent {
  type: 'created' | 'assigned' | 'status_changed' | 'replied' | 'handed_back';
  by: string;
  detail?: string;
  at: string;
}

export interface OrderInfo {
  orderNumber: string;
  status: string;
  items: { name: string; quantity: number; unitPrice: number }[];
  total: number;
  paymentMethod: string;
  paymentStatus: string;
  placedAt: string;
  deliveredAt?: string;
}

export interface TicketDetail {
  ticket: SupportTicket;
  customer: { id: string; name: string; email: string; memberSince: string };
  order: OrderInfo | null;
  conversation: { id: string; title: string; status: string } | null;
  messages: Message[];
  history: TicketEvent[];
  allowedStatuses: TicketStatus[];
  aiPaused: boolean;
  canReply: boolean;
  canHandBack: boolean;
}

export const STATUS_LABELS: Record<TicketStatus, string> = {
  open: 'Open',
  in_progress: 'In progress',
  waiting_on_customer: 'Waiting on customer',
  resolved: 'Resolved',
  closed: 'Closed',
};
