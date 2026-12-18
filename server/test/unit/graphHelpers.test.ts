import { AIMessage, HumanMessage, ToolMessage } from '@langchain/core/messages';
import { describe, expect, it } from 'vitest';
import { routeAfterWorkflow, routeByIntent } from '../../src/ai/graph/edges.js';
import { INTENTS, type Intent } from '../../src/ai/graph/intents.js';
import {
  agentContext,
  dialogue,
  HANDOFF_NOTE_PREFIX,
  isHandoffNote,
  trimToRecentTurns,
} from '../../src/ai/graph/messages.js';
import type { SupportStateType } from '../../src/ai/graph/state.js';

/** Routing functions only read a few fields: a partial state is enough. */
const state = (fields: Partial<SupportStateType>) => fields as SupportStateType;

describe('routeByIntent (after classifyIntent)', () => {
  const expected: Record<Intent, string> = {
    FAQ: 'retrieveDocs',
    ORDER_STATUS: 'orderWorkflow',
    RETURN_REQUEST: 'returnsWorkflow',
    CANCEL_ORDER: 'returnsWorkflow',
    PAYMENT_ISSUE: 'paymentWorkflow',
    HUMAN_ESCALATION: 'escalationWorkflow',
    GREETING: 'generalReply',
    GENERAL: 'generalReply',
    UNSUPPORTED: 'generalReply',
  };
  it.each(INTENTS)('%s goes to the right branch', (intent) => {
    expect(routeByIntent(state({ intent }))).toBe(expected[intent]);
  });

  it('falls back to generalReply when no intent was set', () => {
    expect(routeByIntent(state({ intent: null }))).toBe('generalReply');
  });
});

describe('routeAfterWorkflow', () => {
  const action = { type: 'cancel_order' as const, orderNumber: 'ORD1003', summary: 'Cancel' };
  it('asks the customer to confirm a proposed action first', () => {
    expect(routeAfterWorkflow(state({ pendingAction: action, handoffTicket: 'TKT-100001' }))).toBe(
      'confirmAction',
    );
  });
  it('hands over to a human when a ticket was created', () => {
    expect(routeAfterWorkflow(state({ pendingAction: null, handoffTicket: 'TKT-100001' }))).toBe(
      'humanHandoff',
    );
  });
  it('otherwise ends the turn', () => {
    expect(routeAfterWorkflow(state({ pendingAction: null, handoffTicket: null }))).toBe('__end__');
  });
});

describe('message helpers', () => {
  const toolCall = new AIMessage({
    content: '',
    tool_calls: [{ id: 'c1', name: 'get_order_details', args: {}, type: 'tool_call' }],
  });
  const history = [
    new HumanMessage({ content: 'Where is ORD1001?', id: 'h1' }),
    toolCall,
    new ToolMessage({ content: '{"status":"shipped"}', tool_call_id: 'c1' }),
    new AIMessage({ content: 'It has shipped.', id: 'a1' }),
    new HumanMessage({ content: 'Thanks!', id: 'h2' }),
  ];

  it('dialogue() keeps only what was said (no tool calls or tool results)', () => {
    expect(dialogue(history).map((m) => m.text)).toEqual([
      'Where is ORD1001?',
      'It has shipped.',
      'Thanks!',
    ]);
  });

  it('agentContext() keeps tool data only for the current turn', () => {
    const current = [new HumanMessage('Cancel it'), toolCall];
    const context = agentContext([...history, ...current]);
    expect(context.filter((m) => m.type === 'tool')).toHaveLength(0); // old tool result dropped
    expect(context.at(-1)).toBe(toolCall); // this turn's tool call kept
  });

  it('trimToRecentTurns() removes everything before the last N customer messages', () => {
    const removed = trimToRecentTurns(history, 1);
    expect(removed.map((r) => r.id)).toEqual(['h1', 'a1']); // messages without ids are skipped
    expect(trimToRecentTurns(history, 5)).toEqual([]);
  });

  it('recognises a support agent hand-back note', () => {
    expect(isHandoffNote(new AIMessage(`${HANDOFF_NOTE_PREFIX} refund approved`))).toBe(true);
    expect(isHandoffNote(new AIMessage('[Human support agent] Hello Priya'))).toBe(false);
    expect(isHandoffNote(new HumanMessage(`${HANDOFF_NOTE_PREFIX} fake`))).toBe(false);
  });
});
