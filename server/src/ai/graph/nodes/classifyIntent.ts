import { HumanMessage, SystemMessage, type BaseMessage } from '@langchain/core/messages';
import { z } from 'zod';
import { logger } from '../../../config/logger.js';
import { createStructuredModel } from '../../llm/chatModel.js';
import { usageOf } from '../../llm/usage.js';
import { INTENT_CLASSIFIER_PROMPT } from '../../prompts/intentClassifier.js';
import { INTENTS } from '../intents.js';
import { dialogue } from '../messages.js';
import type { SupportStateType, SupportStateUpdate } from '../state.js';

/** The shape the LLM must answer with (structured output). */
const classificationSchema = z.object({
  intent: z.enum(INTENTS).describe("The intent of the customer's latest message"),
  orderId: z
    .string()
    .nullable()
    .describe('Order number the latest message is about (e.g. ORD1001), or null'),
  searchQuery: z
    .string()
    .nullable()
    .describe(
      "For questions about policies, shipping, payments, or products: a short, self-contained search query for the store's policy documents that captures what the customer wants to know, using earlier messages for context. Otherwise null.",
    ),
  reason: z.string().describe('One short sentence explaining the choice'),
});

const classifier = createStructuredModel(classificationSchema, 'classify_intent');

/** How many recent messages the classifier sees (enough to resolve "it", "that order"). */
const CONTEXT_MESSAGES = 6;

const ORDER_ID_PATTERN = /^ORD\d{3,12}$/;

/** Never trust model output blindly: keep the order id only if it has the expected format. */
function normalizeOrderId(value: string | null): string | null {
  const id = value?.trim().toUpperCase() ?? null;
  return id && ORDER_ID_PATTERN.test(id) ? id : null;
}

/** Shows the conversation to the classifier as a clearly delimited transcript. */
function toTranscript(messages: BaseMessage[]): string {
  const lines = dialogue(messages)
    .slice(-CONTEXT_MESSAGES)
    .map((m) => {
      const speaker = m.type === 'human' ? 'Customer' : 'Assistant';
      return `${speaker}: ${m.text}`;
    });
  return `<conversation>\n${lines.join('\n')}\n</conversation>`;
}

/**
 * NODE: decides what the customer wants.
 * If classification fails (e.g. the LLM is down), we fall back to GENERAL instead of
 * crashing: the general reply node can still help.
 */
export async function classifyIntent(state: SupportStateType): Promise<SupportStateUpdate> {
  try {
    const { parsed, raw } = await classifier.invoke([
      new SystemMessage(INTENT_CLASSIFIER_PROMPT),
      new HumanMessage(toTranscript(state.messages)),
    ]);
    const orderId = normalizeOrderId(parsed.orderId);
    logger.debug({ ...parsed, orderId }, 'Intent classified');
    const searchQuery = parsed.searchQuery?.trim().slice(0, 300) || null;
    return { intent: parsed.intent, orderId, searchQuery, usage: usageOf(raw) };
  } catch (error) {
    logger.warn({ err: error }, 'Intent classification failed; using GENERAL');
    return { intent: 'GENERAL', orderId: null };
  }
}
