import { ORDER_INTENTS } from './intents.js';
import type { SupportStateType } from './state.js';

/** The nodes that classifyIntent can route to. */
export const ROUTES = ['retrieveDocs', 'orderSupport', 'escalation', 'generalReply'] as const;
export type Route = (typeof ROUTES)[number];

/**
 * CONDITIONAL EDGE: looks at the state after classification and returns the NAME of
 * the next node. A plain function, so it is easy to unit test (Phase 12).
 */
export function routeByIntent(state: SupportStateType): Route {
  const intent = state.intent ?? 'GENERAL';

  if (intent === 'FAQ') return 'retrieveDocs'; // RAG: search first, then answer
  if (ORDER_INTENTS.has(intent)) return 'orderSupport';
  if (intent === 'HUMAN_ESCALATION' || intent === 'PAYMENT_ISSUE') return 'escalation';
  return 'generalReply'; // GREETING, GENERAL, UNSUPPORTED
}
