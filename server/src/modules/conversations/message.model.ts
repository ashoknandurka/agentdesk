import { model, Schema, type Types } from 'mongoose';
import type {
  MessageAction,
  MessageMetadata,
  MessageRole,
  MessageSource,
  ToolCallRecord,
} from './conversation.types.js';

/** MongoDB collection: `messages`. One document per chat message. */
export interface MessageDoc {
  _id: Types.ObjectId;
  conversationId: Types.ObjectId;
  role: MessageRole;
  content: string;
  metadata?: MessageMetadata;
  sources?: MessageSource[];
  action?: MessageAction;
  /** Only on 'agent' messages: which support agent wrote it. */
  author?: { userId: Types.ObjectId; name: string };
  createdAt: Date;
}

const messageSchema = new Schema<MessageDoc>(
  {
    conversationId: { type: Schema.Types.ObjectId, ref: 'Conversation', required: true },
    role: { type: String, enum: ['user', 'assistant', 'agent'], required: true },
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
          toolCalls: {
            type: [
              new Schema<ToolCallRecord>(
                { name: { type: String, required: true }, ok: { type: Boolean, required: true } },
                { _id: false },
              ),
            ],
            default: undefined,
          },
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
    // Only on replies that propose an action. The one field that changes after saving:
    // action.status moves from 'pending' to confirmed/declined/failed/expired.
    action: {
      type: new Schema<MessageAction>(
        {
          type: { type: String, enum: ['cancel_order'], required: true },
          orderNumber: { type: String, required: true },
          reason: { type: String, maxlength: 500 },
          summary: { type: String, required: true },
          status: {
            type: String,
            enum: ['pending', 'confirmed', 'declined', 'failed', 'expired'],
            required: true,
          },
        },
        { _id: false },
      ),
      default: undefined,
    },
    author: {
      type: new Schema<NonNullable<MessageDoc['author']>>(
        {
          userId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
          name: { type: String, required: true },
        },
        { _id: false },
      ),
      default: undefined,
    },
    // Message text never changes, so only createdAt. Set explicitly by the repository so the
    // customer's message keeps the time it was received, not the time it was saved.
    createdAt: { type: Date, required: true, immutable: true },
  },
  // __v is Mongoose's document version counter; messages are never edited, so skip it.
  { versionKey: false },
);

// Chat window + LLM history: "messages of this conversation, in time order".
messageSchema.index({ conversationId: 1, createdAt: 1 });

export const MessageModel = model<MessageDoc>('Message', messageSchema);
