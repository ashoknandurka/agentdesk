import { z } from 'zod';
import { sendMessageSchema } from '../chat/chat.schemas.js';
import { TICKET_STATUSES } from '../tickets/ticket.types.js';

export const ticketNumberSchema = z
  .string()
  .trim()
  .toUpperCase()
  .regex(/^TKT-\d{6}$/, 'Ticket numbers look like TKT-100001');

export const queueQuerySchema = z.object({
  view: z.enum(['active', 'mine', 'done']).default('active'),
});

export const statusChangeSchema = z.object({ status: z.enum(TICKET_STATUSES) });

/** Same limits as a customer message. */
export const agentReplySchema = sendMessageSchema;

export const handBackSchema = z.object({
  /** Optional private note for the assistant ("refund approved, ₹499 in 5–7 days"). */
  note: z.string().trim().max(500).optional(),
});
