import { AIMessage, RemoveMessage, type BaseMessage } from '@langchain/core/messages';

/**
 * Helpers for the message list kept in the graph state.
 *
 * With a checkpointer, the state keeps EVERYTHING: customer messages, replies, and the
 * agent's tool calls and tool results. The LLM doesn't need all of that:
 *  - previous turns: only the dialogue (what was said), not old tool data;
 *    the agent simply calls a tool again and gets fresh data;
 *  - the current turn: everything, including this turn's tool calls and results.
 */

const isHuman = (m: BaseMessage) => m.type === 'human';

/** Index of the latest customer message (the start of the current turn). */
function currentTurnStart(messages: BaseMessage[]): number {
  return messages.findLastIndex(isHuman);
}

/** Only what was said: customer messages and the assistant's text replies. */
export function dialogue(messages: BaseMessage[]): BaseMessage[] {
  return messages.flatMap((m) => {
    if (isHuman(m)) return [m];
    if (m.type !== 'ai' || !m.text.trim()) return []; // tool results, tool-call-only messages
    // Keep the words, drop any tool calls (a model without tools would reject them).
    return AIMessage.isInstance(m) && m.tool_calls?.length ? [new AIMessage(m.text)] : [m];
  });
}

/** What the tool-using agent sees: the earlier dialogue + the whole current turn. */
export function agentContext(messages: BaseMessage[]): BaseMessage[] {
  const start = Math.max(currentTurnStart(messages), 0);
  return [...dialogue(messages.slice(0, start)), ...messages.slice(start)];
}

/**
 * Keeps the stored state small: returns RemoveMessage instructions for everything
 * before the `maxTurns`-th most recent customer message. (The full history stays in
 * our `messages` collection; this only limits the agent's working memory.)
 */
export function trimToRecentTurns(messages: BaseMessage[], maxTurns: number): RemoveMessage[] {
  const humanIndexes = messages.flatMap((m, i) => (isHuman(m) ? [i] : []));
  if (humanIndexes.length <= maxTurns) return [];
  const keepFrom = humanIndexes[humanIndexes.length - maxTurns] ?? 0;
  return messages
    .slice(0, keepFrom)
    .flatMap((m) => (m.id ? [new RemoveMessage({ id: m.id })] : []));
}

/** Marks a support agent's note to the assistant (added on hand-back; not a chat reply). */
export const HANDOFF_NOTE_PREFIX = '[Human support agent] Note for the assistant:';

export const isHandoffNote = (m: BaseMessage) =>
  AIMessage.isInstance(m) && m.text.startsWith(HANDOFF_NOTE_PREFIX);
