import mongoose from 'mongoose';
import { ConversationModel, type ConversationDoc } from './conversation.model.js';
import type { ClientSession } from 'mongoose';
import type {
  ActionStatus,
  ConversationRecord,
  Message,
  MessageAction,
  MessageAuthor,
  MessageRole,
  MessageMetadata,
  MessageSource,
  ProposedAction,
} from './conversation.types.js';
import { MessageModel, type MessageDoc } from './message.model.js';

/**
 * The ONLY file that talks to MongoDB about conversations and messages.
 * In Phase 3 this was an in-memory Map. Services call the same kind of functions, so
 * moving to MongoDB did not change any business rules.
 *
 * Every read takes the owner's userId and puts it INTO the query, so another user's
 * conversation is simply "not found".
 */

// ---------- mapping: MongoDB documents -> plain domain objects ----------

function toConversation(doc: ConversationDoc): ConversationRecord {
  return {
    id: doc._id.toString(),
    userId: doc.userId.toString(),
    title: doc.title,
    status: doc.status,
    createdAt: doc.createdAt.toISOString(),
    updatedAt: doc.updatedAt.toISOString(),
  };
}

function toMessage(doc: MessageDoc): Message {
  return {
    id: doc._id.toString(),
    conversationId: doc.conversationId.toString(),
    role: doc.role,
    content: doc.content,
    ...(doc.metadata?.intent ? { intent: doc.metadata.intent } : {}),
    ...(doc.sources?.length
      ? {
          sources: doc.sources.map(({ documentId, title, fileName, page }) => ({
            documentId,
            title,
            fileName,
            ...(page ? { page } : {}),
          })),
        }
      : {}),
    ...(doc.action
      ? {
          action: {
            type: doc.action.type,
            orderNumber: doc.action.orderNumber,
            summary: doc.action.summary,
            status: doc.action.status,
            ...(doc.action.reason ? { reason: doc.action.reason } : {}),
          },
        }
      : {}),
    ...(doc.metadata?.toolCalls?.length
      ? { toolsUsed: doc.metadata.toolCalls.map((call) => call.name) }
      : {}),
    ...(doc.author ? { authorName: doc.author.name.split(' ')[0] } : {}),
    createdAt: doc.createdAt.toISOString(),
  };
}

// ---------- queries ----------

export const conversationRepository = {
  async create(userId: string, title: string): Promise<ConversationRecord> {
    const doc = await ConversationModel.create({ userId, title });
    return toConversation(doc.toObject());
  },

  /** Uses the { userId, updatedAt } index: no in-memory sorting needed. */
  async listByUser(userId: string): Promise<ConversationRecord[]> {
    const docs = await ConversationModel.find({ userId })
      .sort({ updatedAt: -1 })
      .limit(100)
      .lean<ConversationDoc[]>();
    return docs.map(toConversation);
  },

  async findOwned(id: string, userId: string): Promise<ConversationRecord | null> {
    const doc = await ConversationModel.findOne({ _id: id, userId }).lean<ConversationDoc>();
    return doc ? toConversation(doc) : null;
  },

  /**
   * Deletes the conversation AND its messages in one transaction: either both are
   * removed or neither is (no orphan messages if something fails halfway).
   */
  async deleteOwned(id: string, userId: string): Promise<boolean> {
    return mongoose.connection.transaction(async (session) => {
      const { deletedCount } = await ConversationModel.deleteOne({ _id: id, userId }, { session });
      if (deletedCount === 0) return false;
      await MessageModel.deleteMany({ conversationId: id }, { session });
      return true;
    });
  },

  /**
   * The newest `limit` messages, returned oldest-first (reading order).
   * Used for the chat window and for the LLM's short-term memory.
   */
  async listRecentMessages(conversationId: string, limit: number): Promise<Message[]> {
    const docs = await MessageModel.find({ conversationId })
      .sort({ createdAt: -1 }) // the index is read backwards: no in-memory sort
      .limit(limit)
      .lean<MessageDoc[]>();
    return docs.reverse().map(toMessage);
  },

  /**
   * Saves one complete chat turn in a transaction:
   * the customer's message, the assistant's reply, and the conversation update
   * (title on the first message; updatedAt always, which moves it to the top of the list).
   */
  async saveTurn(turn: {
    conversationId: string;
    userText: string;
    userCreatedAt: Date;
    assistantText: string;
    assistantMetadata: MessageMetadata;
    assistantSources?: MessageSource[];
    assistantAction?: ProposedAction;
    newTitle?: string;
  }): Promise<{ userMessage: Message; assistantMessage: Message }> {
    return mongoose.connection.transaction(async (session) => {
      const [userDoc, assistantDoc] = await MessageModel.create(
        [
          {
            conversationId: turn.conversationId,
            role: 'user',
            content: turn.userText,
            createdAt: turn.userCreatedAt,
          },
          {
            conversationId: turn.conversationId,
            role: 'assistant',
            content: turn.assistantText,
            metadata: turn.assistantMetadata,
            sources: turn.assistantSources?.length ? turn.assistantSources : undefined,
            action: turn.assistantAction
              ? ({ ...turn.assistantAction, status: 'pending' } satisfies MessageAction)
              : undefined,
            createdAt: new Date(),
          },
        ],
        { session, ordered: true },
      );

      // timestamps: true makes Mongoose set updatedAt on this update automatically.
      await ConversationModel.updateOne(
        { _id: turn.conversationId },
        turn.newTitle ? { title: turn.newTitle } : {},
        { session },
      );

      if (!userDoc || !assistantDoc) throw new Error('Failed to save chat turn');
      return { userMessage: toMessage(userDoc), assistantMessage: toMessage(assistantDoc) };
    });
  },

  /** One message of this conversation (with its action), or null. */
  async findMessage(conversationId: string, messageId: string) {
    const doc = await MessageModel.findOne({ _id: messageId, conversationId }).lean<MessageDoc>();
    return doc ? { message: toMessage(doc), createdAt: doc.createdAt } : null;
  },

  /**
   * Moves an action from one status to another. The filter includes the EXPECTED
   * current status, so two clicks (or two tabs) can't both succeed: only the first
   * matches, the second gets null.
   */
  async setActionStatus(
    messageId: string,
    from: ActionStatus,
    to: ActionStatus,
    session?: ClientSession,
  ): Promise<Message | null> {
    const doc = await MessageModel.findOneAndUpdate(
      { _id: messageId, 'action.status': from },
      { $set: { 'action.status': to } },
      { returnDocument: 'after', session },
    ).lean<MessageDoc>();
    return doc ? toMessage(doc) : null;
  },

  /** A new message instead of a button press: earlier proposals can no longer be confirmed. */
  async expirePendingActions(conversationId: string): Promise<void> {
    await MessageModel.updateMany(
      { conversationId, 'action.status': 'pending' },
      { $set: { 'action.status': 'expired' } },
    );
  },

  /** Saves one message without a reply (e.g. while a human agent handles the chat). */
  async saveMessage(input: {
    conversationId: string;
    role: MessageRole;
    content: string;
    createdAt?: Date;
    metadata?: MessageMetadata;
    author?: MessageAuthor;
  }): Promise<Message> {
    const [doc] = await MessageModel.create([{ createdAt: new Date(), ...input }]);
    await ConversationModel.updateOne({ _id: input.conversationId }, {});
    if (!doc) throw new Error('Failed to save message');
    return toMessage(doc);
  },

  /** Customer and human-agent messages since a moment (the handoff transcript). */
  async listMessagesSince(conversationId: string, since: Date): Promise<Message[]> {
    const docs = await MessageModel.find({
      conversationId,
      createdAt: { $gt: since },
      role: { $in: ['user', 'agent'] },
    })
      .sort({ createdAt: 1 })
      .lean<MessageDoc[]>();
    return docs.map(toMessage);
  },

  /** 'escalated' = a human support agent has taken over; 'active' = the assistant answers. */
  async setStatus(conversationId: string, status: 'active' | 'escalated'): Promise<void> {
    await ConversationModel.updateOne(
      { _id: conversationId },
      status === 'escalated'
        ? { status, escalatedAt: new Date() }
        : { status, $unset: { escalatedAt: 1 } },
    );
  },

  async findById(
    conversationId: string,
  ): Promise<(ConversationRecord & { escalatedAt?: string }) | null> {
    const doc = await ConversationModel.findById(conversationId).lean<ConversationDoc>();
    return doc
      ? {
          ...toConversation(doc),
          ...(doc.escalatedAt ? { escalatedAt: doc.escalatedAt.toISOString() } : {}),
        }
      : null;
  },
};
