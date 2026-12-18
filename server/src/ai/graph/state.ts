import { MessagesValue, ReducedValue, StateSchema } from '@langchain/langgraph';
import { z } from 'zod';
import { addUsage, llmUsageSchema, NO_USAGE } from '../llm/usage.js';
import { INTENTS } from './intents.js';

/** One retrieved knowledge-base chunk (see ai/rag/retriever.ts). */
export const retrievedChunkSchema = z.object({
  text: z.string(),
  documentId: z.string(),
  title: z.string(),
  fileName: z.string(),
  page: z.number().optional(),
  score: z.number(),
});
export type RetrievedChunk = z.infer<typeof retrievedChunkSchema>;

/** An irreversible action the agent proposed; the customer must confirm it. */
export const proposedActionSchema = z.object({
  type: z.literal('cancel_order'),
  orderNumber: z.string(),
  reason: z.string().optional(),
  summary: z.string(),
});

/**
 * The graph's STATE: one typed object that flows through every node.
 * A node receives the whole state and returns only the fields it wants to change.
 *
 * Since Phase 9 the state is SAVED per conversation by the checkpointer, so it lives
 * across turns. Two kinds of fields:
 *  - long-lived: messages (trimmed to recent turns), usage (running total)
 *  - per-turn:   everything else; reset by the startTurn node at the start of each turn
 *
 * How updates are merged depends on each field:
 *  - plain Zod fields: the new value REPLACES the old one (the default)
 *  - messages: a reducer APPENDS new messages (and handles RemoveMessage)
 *  - usage: a reducer ADDS token counts from every LLM call
 */
export const SupportState = new StateSchema({
  messages: MessagesValue,

  // ---- classification (classifyIntent)
  intent: z.enum(INTENTS).nullable().default(null),
  /** The order the customer is talking about, if any (validated format, e.g. ORD1001). */
  orderId: z.string().nullable().default(null),
  /** A standalone search query for the knowledge base. */
  searchQuery: z.string().nullable().default(null),

  // ---- RAG (retrieveDocs)
  retrievedChunks: z.array(retrievedChunkSchema).default(() => []),
  retrievalFailed: z.boolean().default(false),

  // ---- agent loop guards (workflows)
  toolRounds: z.number().default(0),
  correction: z.string().nullable().default(null),
  verifyAttempts: z.number().default(0),

  // ---- human-in-the-loop (set by tools, consumed by the interrupt nodes)
  /** Set by request_order_cancellation: needs the customer's confirmation. */
  pendingAction: proposedActionSchema.nullable().default(null),
  /** Set by create_support_ticket: hand the conversation to a human. */
  handoffTicket: z.string().nullable().default(null),
  /** Outcome of a confirmed/declined action (read by the chat service). */
  actionResult: z.enum(['confirmed', 'declined', 'failed']).nullable().default(null),

  /** Which model wrote the reply ('none' when a node answered without the LLM). */
  replyModel: z.string().default('none'),

  /** Running total for the conversation; per-turn usage = after − before. */
  usage: new ReducedValue(
    llmUsageSchema.default(() => NO_USAGE),
    {
      inputSchema: llmUsageSchema,
      reducer: addUsage,
    },
  ),
});

export type SupportStateType = typeof SupportState.State;
export type SupportStateUpdate = typeof SupportState.Update;
