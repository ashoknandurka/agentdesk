import { describe, expect, it } from 'vitest';
import { canTransition, STATUS_TRANSITIONS } from '../../src/modules/tickets/ticket.rules.js';
import { TICKET_STATUSES } from '../../src/modules/tickets/ticket.types.js';

describe('ticket status state machine', () => {
  it('follows the normal lifecycle', () => {
    expect(canTransition('open', 'in_progress')).toBe(true);
    expect(canTransition('in_progress', 'waiting_on_customer')).toBe(true);
    expect(canTransition('waiting_on_customer', 'in_progress')).toBe(true);
    expect(canTransition('in_progress', 'resolved')).toBe(true);
    expect(canTransition('resolved', 'closed')).toBe(true);
  });

  it('never goes backwards to open, and closed is final', () => {
    for (const from of TICKET_STATUSES) expect(canTransition(from, 'open')).toBe(false);
    expect(STATUS_TRANSITIONS.closed).toEqual([]);
  });

  it('never lists a status as a transition to itself', () => {
    for (const from of TICKET_STATUSES) expect(canTransition(from, from)).toBe(false);
  });
});
