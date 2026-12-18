import { AIMessage, type BaseMessage } from '@langchain/core/messages';
import { z } from 'zod';

/**
 * Token usage across ALL LLM calls in one graph run (a turn can now make several:
 * classify the intent, then write the reply). Summed by a LangGraph reducer.
 */
export const llmUsageSchema = z.object({
  calls: z.number(),
  inputTokens: z.number(),
  outputTokens: z.number(),
});
export type LlmUsage = z.infer<typeof llmUsageSchema>;

export const NO_USAGE: LlmUsage = { calls: 0, inputTokens: 0, outputTokens: 0 };

/** Token usage of one LLM response (only AI messages carry usage information). */
export function usageOf(message: BaseMessage): LlmUsage {
  const usage = AIMessage.isInstance(message) ? message.usage_metadata : undefined;
  return {
    calls: 1,
    inputTokens: usage?.input_tokens ?? 0,
    outputTokens: usage?.output_tokens ?? 0,
  };
}

export function addUsage(a: LlmUsage, b: LlmUsage): LlmUsage {
  return {
    calls: a.calls + b.calls,
    inputTokens: a.inputTokens + b.inputTokens,
    outputTokens: a.outputTokens + b.outputTokens,
  };
}

/** Which model actually answered (with fallbacks, not always LLM_MODEL). */
export function modelOf(message: BaseMessage): string {
  const metadata = message.response_metadata as { model?: unknown } | undefined;
  return typeof metadata?.model === 'string' ? metadata.model : 'unknown';
}
