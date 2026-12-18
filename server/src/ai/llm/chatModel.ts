import { ChatGoogle } from '@langchain/google/node';
import { env } from '../../config/env.js';

/**
 * The ONLY file that knows which LLM provider we use.
 *
 * Everything else asks for "the chat model" and talks to it through LangChain's common
 * interface (`.invoke(messages)`). To switch to another provider (Groq, Claude, OpenAI…),
 * install its LangChain package and change this file and the env variables.
 */

function createGeminiModel(model: string) {
  return new ChatGoogle({
    model,
    apiKey: env.GEMINI_API_KEY,
    maxOutputTokens: env.LLM_MAX_OUTPUT_TOKENS,
    reasoningEffort: env.LLM_REASONING_EFFORT,
    // Retry brief failures (network blips, 429, 5xx) with exponential backoff.
    // Kept small so a struggling model hands over to the fallback quickly.
    maxRetries: 1,
  }).withConfig({
    // A time limit PER MODEL: if this model hangs, it is abandoned and the next fallback
    // gets its own full time budget. (A single timeout around the whole call would
    // cancel the fallbacks too.)
    timeout: env.LLM_TIMEOUT_MS,
  });
}

function buildChatModel() {
  const primary = createGeminiModel(env.LLM_MODEL);
  if (env.LLM_FALLBACK_MODELS.length === 0) return primary;

  // If the primary call throws (after its retries), LangChain tries each fallback in order.
  return primary.withFallbacks(env.LLM_FALLBACK_MODELS.map(createGeminiModel));
}

/** Created once and reused: the client holds connections and settings. */
let chatModel: ReturnType<typeof buildChatModel> | undefined;

export function getChatModel() {
  chatModel ??= buildChatModel();
  return chatModel;
}
