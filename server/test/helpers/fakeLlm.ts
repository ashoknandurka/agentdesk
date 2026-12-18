import { AIMessage, type BaseMessage } from '@langchain/core/messages';
import type { Intent } from '../../src/ai/graph/intents.js';

/**
 * A SCRIPTED LLM for tests. Replaces src/ai/llm/chatModel.ts (see `vi.mock` in tests).
 *
 * Real LLM output varies from run to run, so tests that call a real model are slow,
 * cost money, and are flaky. Instead, each test scripts what "the model" answers, and
 * checks what OUR code does with that answer: which tools run, what is saved, what the
 * customer sees. (The real model's quality is measured separately: `npm run eval`.)
 */

/** A reply: plain text, a full AIMessage (e.g. with tool_calls), or a function of the prompt. */
export type ScriptedReply = string | AIMessage | ((messages: BaseMessage[]) => string | AIMessage);

export interface ScriptedIntent {
  intent: Intent;
  orderId?: string | null;
  searchQuery?: string | null;
}

interface LlmCall {
  kind: 'classify' | 'chat' | 'tools';
  messages: BaseMessage[];
}

const USAGE = { input_tokens: 100, output_tokens: 20, total_tokens: 120 };
const script = {
  intents: [] as (ScriptedIntent | Error)[],
  replies: [] as (ScriptedReply | Error)[],
  calls: [] as LlmCall[],
};

const toMessage = (reply: string | AIMessage) =>
  typeof reply === 'string'
    ? new AIMessage({
        content: reply,
        usage_metadata: USAGE,
        response_metadata: { model: 'fake-llm' },
      })
    : reply;

async function nextReply(kind: LlmCall['kind'], messages: BaseMessage[]): Promise<AIMessage> {
  script.calls.push({ kind, messages });
  const next = script.replies.shift();
  if (next === undefined) throw new Error(`fakeLlm: no scripted reply left for a "${kind}" call`);
  if (next instanceof Error) throw next;
  return toMessage(typeof next === 'function' ? next(messages) : next);
}

let toolCallCounter = 0;

export const fakeLlm = {
  /** What the intent classifier answers next (one entry per customer message). */
  classifyAs(...intents: (ScriptedIntent | Intent | Error)[]) {
    script.intents.push(...intents.map((i) => (typeof i === 'string' ? { intent: i } : i)));
  },
  /** What the chat / tool-calling model answers next, in order. */
  reply(...replies: (ScriptedReply | Error)[]) {
    script.replies.push(...replies);
  },
  /** An AIMessage asking to run one tool (what a real model returns for tool calling). */
  toolCall(name: string, args: Record<string, unknown>): AIMessage {
    return new AIMessage({
      content: '',
      tool_calls: [{ id: `call_${++toolCallCounter}`, name, args, type: 'tool_call' }],
      usage_metadata: USAGE,
      response_metadata: { model: 'fake-llm' },
    });
  },
  /** Every call the code made, with the exact messages (prompt) it sent. */
  get calls(): readonly LlmCall[] {
    return script.calls;
  },
  /** Scripted answers nobody asked for: usually a sign the flow took a different path. */
  get unused() {
    return { intents: script.intents.length, replies: script.replies.length };
  },
  reset() {
    script.intents.length = 0;
    script.replies.length = 0;
    script.calls.length = 0;
  },
};

/** The replacement module for src/ai/llm/chatModel.ts (same exports, scripted behaviour). */
export const fakeChatModelModule = {
  getChatModel: () => ({ invoke: (messages: BaseMessage[]) => nextReply('chat', messages) }),
  createToolCallingModel: () => ({
    invoke: (messages: BaseMessage[]) => nextReply('tools', messages),
  }),
  createStructuredModel: () => ({
    invoke: async (messages: BaseMessage[]) => {
      script.calls.push({ kind: 'classify', messages });
      const next = script.intents.shift();
      if (next === undefined) throw new Error('fakeLlm: no scripted intent left');
      if (next instanceof Error) throw next;
      return {
        parsed: { orderId: null, searchQuery: null, reason: 'scripted', ...next },
        raw: toMessage(''),
      };
    },
  }),
};
