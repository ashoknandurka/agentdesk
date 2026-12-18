import { model, Schema, type Types } from 'mongoose';
import type { ConversationStatus } from './conversation.types.js';

/**
 * MongoDB collection: `conversations`. One document per chat thread.
 * Messages live in their own collection (see message.model.ts) because a conversation
 * can grow without limit, and MongoDB documents are capped at 16 MB.
 */
export interface ConversationDoc {
  _id: Types.ObjectId;
  userId: Types.ObjectId;
  title: string;
  status: ConversationStatus;
  /** When a human support agent took over (while status is 'escalated'). */
  escalatedAt?: Date;
  createdAt: Date;
  updatedAt: Date;
}

const conversationSchema = new Schema<ConversationDoc>(
  {
    userId: { type: Schema.Types.ObjectId, required: true }, // ref: users (Phase 10)
    title: { type: String, required: true, trim: true, maxlength: 200 },
    status: { type: String, enum: ['active', 'escalated', 'closed'], default: 'active' },
    escalatedAt: Date,
  },
  // Mongoose fills createdAt and keeps updatedAt current on every update.
  // __v (Mongoose's version counter) is not needed: we never edit arrays here.
  { timestamps: true, versionKey: false },
);

// Sidebar query: "this user's conversations, most recent first".
// Equality field first (userId), then the sort field (updatedAt).
conversationSchema.index({ userId: 1, updatedAt: -1 });

export const ConversationModel = model<ConversationDoc>('Conversation', conversationSchema);
