import { SystemMessage, type BaseMessage } from '@langchain/core/messages';
import { getChatModel } from './chatModel.js';
import { modelOf, usageOf, type LlmUsage } from './usage.js';

export interface GeneratedText {
  text: string;
  model: string;
  usage: LlmUsage;
}

/** One free-text LLM call: system prompt + conversation in, reply text + usage out. */
export async function generateText(
  systemPrompt: string,
  conversation: BaseMessage[],
): Promise<GeneratedText> {
  const response = await getChatModel().invoke([new SystemMessage(systemPrompt), ...conversation]);
  const text = response.text.trim();
  if (!text) throw new Error('The model returned an empty reply');
  return { text, model: modelOf(response), usage: usageOf(response) };
}
