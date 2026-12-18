import type { TicketStatus } from './ticket.types.js';

/**
 * The ticket LIFECYCLE as a state machine: which status may follow which.
 * The server enforces it; the dashboard only offers the moves listed here.
 *
 *   open ──► in_progress ◄──► waiting_on_customer
 *     │           │                  │
 *     └───────────┴────────┬─────────┘
 *                          ▼
 *                      resolved ──► closed (final)
 */
export const STATUS_TRANSITIONS: Readonly<Record<TicketStatus, readonly TicketStatus[]>> = {
  open: ['in_progress', 'waiting_on_customer', 'resolved', 'closed'],
  in_progress: ['waiting_on_customer', 'resolved', 'closed'],
  waiting_on_customer: ['in_progress', 'resolved', 'closed'],
  resolved: ['closed'],
  closed: [],
};

export const canTransition = (from: TicketStatus, to: TicketStatus) =>
  STATUS_TRANSITIONS[from].includes(to);

/** Statuses that END the human part of the conversation. */
export const FINISHED_STATUSES: readonly TicketStatus[] = ['resolved', 'closed'];

/** Sort order of the support queue: most urgent first. */
export const PRIORITY_RANK = { urgent: 0, high: 1, normal: 2, low: 3 } as const;
