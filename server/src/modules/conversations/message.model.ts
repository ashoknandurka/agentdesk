import { model, Schema, type Types } from 'mongoose';
import type { MessageMetadata, MessageRole, MessageSource } from './conversation.types.js';

/** MongoDB collection: `messages`. One document per chat message. */
export interface MessageDoc {
  _id: Types.ObjectId;
  conversationId: Types.ObjectId;
  role: MessageRole;
  content: string;
  metadata?: MessageMetadata;
  sources?: MessageSource[];
  createdAt: Date;
}

const messageSchema = new Schema<MessageDoc>(
  {
    conversationId: { type: Schema.Types.ObjectId, ref: 'Conversation', required: true },
    role: { type: String, enum: ['user', 'assistant'], required: true },
    content: { type: String, required: true, maxlength: 20_000 },
    // Only on assistant messages: which model answered, how fast, tokens, detected intent.
    metadata: {
      type: new Schema<MessageMetadata>(
        {
          model: { type: String, required: true },
          latencyMs: { type: Number, required: true },
          inputTokens: Number,
          outputTokens: Number,
          llmCalls: Number,
          intent: String,
          orderId: String,
        },
        { _id: false },
      ),
      default: undefined,
    },
    // Only on answers grounded in the knowledge base: which passages were used.
    sources: {
      type: [
        new Schema<MessageSource>(
          {
            documentId: { type: String, required: true },
            title: { type: String, required: true },
            fileName: { type: String, required: true },
            page: Number,
          },
          { _id: false },
        ),
      ],
      default: undefined,
    },
    // Messages never change, so only createdAt. Set explicitly by the repository so the
    // customer's message keeps the time it was received, not the time it was saved.
    createdAt: { type: Date, required: true, immutable: true },
  },
  // __v is Mongoose's document version counter; messages are never edited, so skip it.
  { versionKey: false },
);

// Chat window + LLM history: "messages of this conversation, in time order".
messageSchema.index({ conversationId: 1, createdAt: 1 });

export const MessageModel = model<MessageDoc>('Message', messageSchema);
