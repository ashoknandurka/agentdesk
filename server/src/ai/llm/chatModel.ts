import { ChatGoogle } from '@langchain/google/node';
import type { BindToolsInput } from '@langchain/core/language_models/chat_models';
import type { Runnable } from '@langchain/core/runnables';
import type { z } from 'zod';
import { env } from '../../config/env.js';

/**
 * The ONLY file that knows which LLM provider we use.
 *
 * Everything else asks for "the chat model" (free text) or "a structured model"
 * (typed JSON validated by a Zod schema) and uses LangChain's common `.invoke()`.
 * To switch to another provider (Groq, Claude, OpenAI…), install its LangChain package
 * and change this file and the env variables.
 */

function createGemini(model: string) {
  return new ChatGoogle({
    model,
    apiKey: env.GEMINI_API_KEY,
    maxOutputTokens: env.LLM_MAX_OUTPUT_TOKENS,
    reasoningEffort: env.LLM_REASONING_EFFORT,
    // Retry brief failures (network blips, 429, 5xx) with exponential backoff.
    // Kept small so a struggling model hands over to the fallback quickly.
    maxRetries: 1,
  });
}

/**
 * Builds the same runnable for the primary model and every fallback model, then chains
 * them: if one fails (after its retries) or exceeds its OWN time limit, the next is tried.
 * (A single timeout around the whole chain would cancel the fallbacks too.)
 */
function withFallbacks<I, O>(build: (model: string) => Runnable<I, O>): Runnable<I, O> {
  const [primary, ...fallbacks] = [env.LLM_MODEL, ...env.LLM_FALLBACK_MODELS].map((model) =>
    build(model).withConfig({ timeout: env.LLM_TIMEOUT_MS }),
  );
  if (!primary) throw new Error('LLM_MODEL is not configured');
  return fallbacks.length > 0 ? primary.withFallbacks(fallbacks) : primary;
}

/** Created once and reused: the client holds connections and settings. */
let chatModel: ReturnType<typeof buildChatModel> | undefined;
const buildChatModel = () => withFallbacks((model) => createGemini(model));

/** For free-text replies. Returns an AIMessage. */
export function getChatModel() {
  chatModel ??= buildChatModel();
  return chatModel;
}

/**
 * For "structured output": the model must answer with JSON matching `schema`.
 * Returns `{ raw, parsed }`: `parsed` is the typed, validated object and `raw` is the
 * original AIMessage (we read token usage from it).
 * Create it once per schema (e.g. at module level), not on every request.
 */
export function createStructuredModel<T extends z.ZodType>(schema: T, name: string) {
  return withFallbacks((model) =>
    createGemini(model).withStructuredOutput(schema, { name, includeRaw: true }),
  );
}

/**
 * For TOOL CALLING: the model receives the tools' names, descriptions and input schemas,
 * and may answer with `tool_calls` (requests to run a tool) instead of, or before, text.
 * Create it once and reuse it.
 */
export function createToolCallingModel(tools: BindToolsInput[]) {
  return withFallbacks((model) => createGemini(model).bindTools(tools));
}
