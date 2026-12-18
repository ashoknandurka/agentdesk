import type { ProposedAction } from '../../modules/conversations/conversation.types.js';

/**
 * The two places where the graph PAUSES for a human (human-in-the-loop).
 *
 * `interrupt(value)` stops the run and saves the state; `value` tells the outside world
 * what the graph is waiting for. The run continues when someone calls
 * `graph.invoke(new Command({ resume }), config)`; the resume value becomes the
 * return value of `interrupt()` inside the node.
 */

/** 1. The CUSTOMER must confirm an irreversible action (e.g. cancelling an order). */
export interface ConfirmActionInterrupt {
  type: 'confirm_action';
  action: ProposedAction;
}
export interface ConfirmActionResume {
  decision: 'confirm' | 'decline';
}

/** 2. A HUMAN SUPPORT AGENT has taken over; the assistant waits until they hand back. */
export interface HumanHandoffInterrupt {
  type: 'human_handoff';
  ticketNumber: string;
}
export interface HandoffResume {
  /** What was said while the assistant was paused, so its memory stays complete. */
  transcript: { role: 'user' | 'agent'; content: string }[];
  /** Optional note from the support agent for the assistant (e.g. how it was resolved). */
  note?: string;
}

export type AgentInterrupt = ConfirmActionInterrupt | HumanHandoffInterrupt;
