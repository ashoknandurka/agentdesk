import type { Intent } from './intents.js';
import type { SupportStateType } from './state.js';
import type { WorkflowName } from './workflows.js';

/**
 * CONDITIONAL EDGES: plain functions that look at the state and return the NAME of the
 * next node. Easy to unit test (Phase 12).
 *
 * Code picks the WORKFLOW (predictable); inside a workflow, the LLM picks the TOOLS.
 */

const WORKFLOW_BY_INTENT: Partial<Record<Intent, WorkflowName>> = {
  ORDER_STATUS: 'orderWorkflow',
  RETURN_REQUEST: 'returnsWorkflow',
  CANCEL_ORDER: 'returnsWorkflow',
  PAYMENT_ISSUE: 'paymentWorkflow',
  HUMAN_ESCALATION: 'escalationWorkflow',
};

export const INTENT_ROUTES = [
  'retrieveDocs',
  'generalReply',
  'orderWorkflow',
  'returnsWorkflow',
  'paymentWorkflow',
  'escalationWorkflow',
] as const;
export type IntentRoute = (typeof INTENT_ROUTES)[number];

/** After classifyIntent. */
export function routeByIntent(state: SupportStateType): IntentRoute {
  const intent = state.intent ?? 'GENERAL';
  if (intent === 'FAQ') return 'retrieveDocs'; // RAG: search first, then answer
  return WORKFLOW_BY_INTENT[intent] ?? 'generalReply'; // GREETING, GENERAL, UNSUPPORTED
}

/** After any workflow: does a human need to act before we're done? */
export function routeAfterWorkflow(
  state: SupportStateType,
): 'confirmAction' | 'humanHandoff' | '__end__' {
  if (state.pendingAction) return 'confirmAction'; // customer must confirm
  if (state.handoffTicket) return 'humanHandoff'; // support agent takes over
  return '__end__';
}
