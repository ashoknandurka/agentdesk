import { z } from 'zod';

/** Limits protect us from huge inputs (and, from Phase 4, from huge LLM bills). */
export const MAX_MESSAGE_LENGTH = 2000;

export const sendMessageSchema = z.object({
  message: z
    .string()
    .trim()
    .min(1, 'Message cannot be empty')
    .max(MAX_MESSAGE_LENGTH, `Message must be at most ${MAX_MESSAGE_LENGTH} characters`),
});

/** The customer's answer to an action the assistant proposed (e.g. cancel an order). */
export const actionDecisionSchema = z.object({
  decision: z.enum(['confirm', 'decline']),
});
