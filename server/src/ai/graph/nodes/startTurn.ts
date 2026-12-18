import { env } from '../../../config/env.js';
import { trimToRecentTurns } from '../messages.js';
import type { SupportStateType, SupportStateUpdate } from '../state.js';

/**
 * NODE: the first step of every customer turn.
 *
 * The checkpointer keeps the state between turns, so values from the previous turn
 * (last intent, retrieved chunks, a cancellation the customer never confirmed…) would
 * still be there. This node resets them, and trims old messages so the saved state
 * (and the prompts) don't grow forever.
 */
export function startTurn(state: SupportStateType): SupportStateUpdate {
  return {
    messages: trimToRecentTurns(state.messages, Math.ceil(env.CHAT_HISTORY_LIMIT / 2)),
    intent: null,
    orderId: null,
    searchQuery: null,
    retrievedChunks: [],
    retrievalFailed: false,
    toolRounds: 0,
    correction: null,
    verifyAttempts: 0,
    pendingAction: null,
    handoffTicket: null,
    actionResult: null,
    replyModel: 'none',
  };
}
