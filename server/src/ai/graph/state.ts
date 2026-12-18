import { MessagesValue, ReducedValue, StateSchema } from '@langchain/langgraph';
import { z } from 'zod';
import { addUsage, llmUsageSchema, NO_USAGE } from '../llm/usage.js';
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
