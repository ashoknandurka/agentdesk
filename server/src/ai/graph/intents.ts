/**
 * Every kind of request the support agent knows about.
 * The descriptions are shown to the classifier LLM, so they are written for it:
 * short, concrete, and with examples.
 */
export const INTENTS = [
  'GREETING',
  'FAQ',
  'ORDER_STATUS',
  'RETURN_REQUEST',
  'CANCEL_ORDER',
  'PAYMENT_ISSUE',
  'HUMAN_ESCALATION',
  'GENERAL',
  'UNSUPPORTED',
] as const;

export type Intent = (typeof INTENTS)[number];

export const INTENT_DESCRIPTIONS: Record<Intent, string> = {
  GREETING: 'Hello, thanks, goodbye, or small talk with no actual request.',
  FAQ: 'A question about store policies or general information that is NOT about one specific order: refund/return/shipping/cancellation policy, payment methods, delivery times, product information. E.g. "What is your refund policy?", "Do you ship to Pune?"',
  ORDER_STATUS:
    'Where a specific order is, when it will arrive, tracking, or delivery problems. E.g. "Where is my order?", "When will it arrive?"',
  RETURN_REQUEST:
    'The customer wants to return or exchange items from a specific order, or asks if their order can be returned. Includes items that arrived damaged, broken, defective, stopped working, or are the wrong size.',
  CANCEL_ORDER: 'The customer wants to cancel a specific order.',
  PAYMENT_ISSUE:
    'A problem with a charge on a specific purchase: charged twice, wrong amount, payment failed but money was taken, refund not received.',
  HUMAN_ESCALATION:
    'The customer explicitly asks for a human, a person, a real agent, or a manager.',
  GENERAL: 'A support-related message that fits none of the above, or is too unclear to classify.',
  UNSUPPORTED:
    'Clearly unrelated to shopping at this store: coding help, homework, jokes, other companies, etc.',
};

/** Intents handled by the order-support branch. */
export const ORDER_INTENTS: ReadonlySet<Intent> = new Set([
  'ORDER_STATUS',
  'RETURN_REQUEST',
  'CANCEL_ORDER',
]);
