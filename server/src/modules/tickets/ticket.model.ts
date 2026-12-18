import { model, Schema, type Types } from 'mongoose';
import {
  TICKET_CATEGORIES,
  TICKET_PRIORITIES,
  TICKET_STATUSES,
  type TicketCategory,
  type TicketCreator,
  type TicketPriority,
  type TicketStatus,
} from './ticket.types.js';

/** MongoDB collection: `supporttickets`. Phase 11 adds assignment and human replies. */
export interface TicketDoc {
  _id: Types.ObjectId;
  ticketNumber: string;
  userId: Types.ObjectId;
  conversationId?: Types.ObjectId;
  orderNumber?: string;
  category: TicketCategory;
  priority: TicketPriority;
  status: TicketStatus;
  subject: string;
  description: string;
  createdBy: TicketCreator;
  createdAt: Date;
  updatedAt: Date;
}

const ticketSchema = new Schema<TicketDoc>(
  {
    ticketNumber: { type: String, required: true, unique: true },
    userId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    conversationId: { type: Schema.Types.ObjectId, ref: 'Conversation' },
    orderNumber: String,
    category: { type: String, enum: TICKET_CATEGORIES, required: true },
    priority: { type: String, enum: TICKET_PRIORITIES, required: true },
    status: { type: String, enum: TICKET_STATUSES, default: 'open' },
    subject: { type: String, required: true, trim: true, maxlength: 150 },
    description: { type: String, required: true, trim: true, maxlength: 2000 },
    createdBy: { type: String, enum: ['ai_assistant', 'customer', 'agent'], required: true },
  },
  { timestamps: true, versionKey: false },
);

ticketSchema.index({ status: 1, createdAt: -1 }); // support dashboard queue (Phase 11)
ticketSchema.index({ userId: 1, createdAt: -1 }); // "my tickets"
ticketSchema.index({ conversationId: 1, category: 1 }); // duplicate check (same chat)
ticketSchema.index({ orderNumber: 1, category: 1 }); // duplicate check (same order)

export const TicketModel = model<TicketDoc>('SupportTicket', ticketSchema);

/**
 * Readable, sequential ticket numbers (TKT-100001, TKT-100002, …).
 * A counter document incremented with $inc is atomic: two tickets created at the same
 * moment can never get the same number.
 */
const CounterModel = model<{ _id: string; seq: number }>(
  'Counter',
  new Schema({ _id: String, seq: { type: Number, default: 0 } }, { versionKey: false }),
);

export async function nextTicketNumber(): Promise<string> {
  const counter = await CounterModel.findOneAndUpdate(
    { _id: 'ticketNumber' },
    { $inc: { seq: 1 } },
    { upsert: true, returnDocument: 'after' },
  ).lean();
  return `TKT-${100_000 + (counter?.seq ?? 0)}`;
}
