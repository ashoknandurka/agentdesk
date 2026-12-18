import { ORDER_INTENTS } from './intents.js';
import type { SupportStateType } from './state.js';

/** The nodes that classifyIntent can route to. */
export const ROUTES = ['retrieveDocs', 'supportAgent', 'generalReply'] as const;
export type Route = (typeof ROUTES)[number];

/**
 * CONDITIONAL EDGE: looks at the state after classification and returns the NAME of
 * the next node. A plain function, so it is easy to unit test (Phase 12).
 *
 * Code picks the BRANCH (predictable); inside the support branch, the LLM picks the TOOLS.
 */
export function routeByIntent(state: SupportStateType): Route {
  const intent = state.intent ?? 'GENERAL';

  if (intent === 'FAQ') return 'retrieveDocs'; // RAG: search first, then answer
  if (ORDER_INTENTS.has(intent) || intent === 'PAYMENT_ISSUE' || intent === 'HUMAN_ESCALATION') {
    return 'supportAgent'; // tool-using agent
  }
  return 'generalReply'; // GREETING, GENERAL, UNSUPPORTED
}
