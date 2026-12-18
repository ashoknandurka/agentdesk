import { MessagesValue, ReducedValue, StateSchema } from '@langchain/langgraph';
import { z } from 'zod';
import { addUsage, llmUsageSchema, NO_USAGE } from '../llm/usage.js';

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
import { INTENTS } from './intents.js';

/**
 * The graph's STATE: one typed object that flows through every node.
 * A node receives the whole state and returns only the fields it wants to change.
 *
 * How updates are merged depends on each field:
 *  - plain Zod fields: the new value REPLACES the old one (the default)
 *  - messages: a reducer APPENDS new messages to the list
 *  - usage: a reducer ADDS token counts from every LLM call
 */
export const SupportState = new StateSchema({
  /** The conversation so far (input), plus the assistant's reply (added by a reply node). */
  messages: MessagesValue,

  /** Set by classifyIntent. */
  intent: z.enum(INTENTS).nullable().default(null),
  /** The order the customer is talking about, if any (validated format, e.g. ORD1001). */
  orderId: z.string().nullable().default(null),
  /** A standalone search query for the knowledge base, written by the classifier. */
  searchQuery: z.string().nullable().default(null),

  /** Set by retrieveDocs: relevant chunks (score above RAG_MIN_SCORE), best first. */
  retrievedChunks: z.array(retrievedChunkSchema).default(() => []),
  /** True if the knowledge base could not be searched (e.g. embedding API down). */
  retrievalFailed: z.boolean().default(false),

  /** How many times the agent has asked for tools in this run (a loop guard). */
  toolRounds: z.number().default(0),
  /** Set by verifyReply when the agent's draft made an unsupported claim (fed back once). */
  correction: z.string().nullable().default(null),
  verifyAttempts: z.number().default(0),

  /** Which model wrote the reply ('none' when a node answered without the LLM). */
  replyModel: z.string().default('none'),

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
