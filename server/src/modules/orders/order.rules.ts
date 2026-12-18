import type { Order, OrderItem, OrderStatus, PaymentMethod } from './order.types.js';

/**
 * BUSINESS RULES for returns and cancellations, as pure functions:
 * (order, input, now) in → decision out. No database, no LLM, no Express.
 *
 * That makes them easy to unit test (Phase 12), and it means the AI tools and the REST
 * API make exactly the same decisions: the LLM can only ASK for a check, it can never
 * change these rules.
 *
 * The numbers come from the store policies (seed/policies). Keep them in sync.
 */

const DAY_MS = 24 * 60 * 60 * 1000;
export const RETURN_WINDOW_DAYS = 10;
export const ELECTRONICS_RETURN_WINDOW_DAYS = 7;
export const ARRIVAL_ISSUE_HOURS = 48;
export const CHANGE_OF_MIND_PICKUP_FEE = 99;

export const RETURN_REASONS = [
  'changed_mind',
  'wrong_size',
  'damaged',
  'defective',
  'wrong_item',
  'missing_parts',
] as const;
export type ReturnReason = (typeof RETURN_REASONS)[number];

/** Reasons where the store is at fault: free pickup. */
const STORE_FAULT = new Set<ReturnReason>(['damaged', 'defective', 'wrong_item', 'missing_parts']);
/** Problems visible on arrival: must be reported within 48 hours (Returns Policy §7). */
const VISIBLE_ON_ARRIVAL = new Set<ReturnReason>(['damaged', 'wrong_item', 'missing_parts']);
/** Never returnable for change of mind (Returns Policy §3). */
const NON_RETURNABLE = new Set<OrderItem['category']>(['innerwear', 'gift_card']);

export const PAYMENT_METHOD_LABELS: Record<PaymentMethod, string> = {
  upi: 'UPI',
  card: 'debit/credit card',
  netbanking: 'net banking',
  wallet: 'wallet',
  cod: 'Cash on Delivery',
};

/** Refund Policy §3: time for the money to arrive after we start the refund. */
export const REFUND_TIMELINES: Record<PaymentMethod, string> = {
  upi: '2 to 4 business days',
  card: '5 to 7 business days',
  netbanking: '3 to 5 business days',
  wallet: '1 to 2 business days',
  cod: '3 to 5 business days to your bank account',
};

const isoDate = (date: Date) => date.toISOString().slice(0, 10);

// ---------------------------------------------------------------- returns

export interface ItemReturnDecision {
  sku: string;
  name: string;
  eligible: boolean;
  explanation: string;
  /** Last day a return can be requested (YYYY-MM-DD), when a window applies. */
  deadline?: string;
  pickupFee: number;
}

export interface ReturnEligibility {
  orderNumber: string;
  orderStatus: OrderStatus;
  reason: ReturnReason;
  deliveredAt?: string;
  anyItemEligible: boolean;
  items: ItemReturnDecision[];
}

function decideItem(item: OrderItem, reason: ReturnReason, deliveredAt: Date, now: Date) {
  const storeFault = STORE_FAULT.has(reason);
  const base = {
    sku: item.sku,
    name: item.name,
    pickupFee: storeFault ? 0 : CHANGE_OF_MIND_PICKUP_FEE,
  };

  // Which window applies? (null = not returnable for this reason)
  let windowMs: number | null;
  let rule: string;
  if (VISIBLE_ON_ARRIVAL.has(reason)) {
    windowMs = ARRIVAL_ISSUE_HOURS * 60 * 60 * 1000;
    rule =
      'damaged, wrong or incomplete items must be reported within 48 hours of delivery; pickup is free and we send a replacement or a full refund';
  } else if (NON_RETURNABLE.has(item.category)) {
    windowMs = storeFault ? ARRIVAL_ISSUE_HOURS * 60 * 60 * 1000 : null;
    rule = storeFault
      ? 'non-returnable items can only be returned if defective, within 48 hours of delivery'
      : 'this item cannot be returned (hygiene or gift card rules)';
  } else if (item.category === 'electronics') {
    windowMs = storeFault ? ELECTRONICS_RETURN_WINDOW_DAYS * DAY_MS : null;
    rule = storeFault
      ? 'electronics can be returned within 7 days of delivery if damaged, defective or not as described; pickup is free'
      : 'change-of-mind returns are not accepted for electronics';
  } else {
    windowMs = RETURN_WINDOW_DAYS * DAY_MS;
    rule = storeFault
      ? 'returnable within 10 days of delivery; pickup is free because the problem is on our side'
      : `returnable within 10 days of delivery; a ₹${CHANGE_OF_MIND_PICKUP_FEE} pickup fee is deducted from the refund`;
  }

  if (windowMs === null) return { ...base, eligible: false, explanation: rule, pickupFee: 0 };

  const deadline = new Date(deliveredAt.getTime() + windowMs);
  const eligible = now <= deadline;
  let explanation = eligible ? rule : `the return window has closed (${rule})`;
  if (item.category === 'beauty' && eligible && !storeFault) {
    explanation += '; beauty products only if the seal is unopened';
  }
  if (reason === 'wrong_size' && eligible && ['clothing', 'footwear'].includes(item.category)) {
    explanation += '; a free size exchange is also possible, subject to stock';
  }
  return {
    ...base,
    eligible,
    explanation,
    deadline: isoDate(deadline),
    pickupFee: eligible ? base.pickupFee : 0,
  };
}

export function checkReturnEligibility(
  order: Order,
  reason: ReturnReason,
  now = new Date(),
): ReturnEligibility {
  const result = {
    orderNumber: order.orderNumber,
    orderStatus: order.status,
    reason,
    deliveredAt: order.deliveredAt,
  };

  if (order.status !== 'delivered' || !order.deliveredAt) {
    const why: Partial<Record<OrderStatus, string>> = {
      cancelled: 'the order was cancelled',
      returned: 'the order has already been returned',
    };
    const explanation =
      why[order.status] ?? 'the order has not been delivered yet; returns open after delivery';
    return {
      ...result,
      anyItemEligible: false,
      items: order.items.map((item) => ({
        sku: item.sku,
        name: item.name,
        eligible: false,
        explanation,
        pickupFee: 0,
      })),
    };
  }

  const deliveredAt = new Date(order.deliveredAt);
  const items = order.items.map((item) => decideItem(item, reason, deliveredAt, now));
  return { ...result, anyItemEligible: items.some((i) => i.eligible), items };
}

// ---------------------------------------------------------------- cancellation

/** Cancellation Policy §5: only before dispatch. */
export const CANCELLABLE_STATUSES: readonly OrderStatus[] = ['placed', 'confirmed', 'packed'];

export interface RefundPlan {
  amount: number;
  method: string;
  /** How long the money takes to arrive once the refund has started. */
  timeline: string | null;
}

export interface CancellationCheck {
  orderNumber: string;
  orderStatus: OrderStatus;
  cancellable: boolean;
  explanation: string;
  /** What the customer gets back if they cancel (only when cancellable). */
  refund?: RefundPlan;
}

/** Whole order cancelled before dispatch: everything paid is refunded (Refund Policy §2). */
export function refundForCancellation(order: Order): RefundPlan {
  if (order.paymentMethod === 'cod') {
    return {
      amount: 0,
      method: 'nothing to refund (Cash on Delivery, no payment taken)',
      timeline: null,
    };
  }
  return {
    amount: order.total,
    method: `original payment method (${PAYMENT_METHOD_LABELS[order.paymentMethod]})`,
    // Cancelled before dispatch: the refund starts immediately (Cancellation Policy §1).
    timeline: REFUND_TIMELINES[order.paymentMethod],
  };
}

export function checkCancellation(order: Order): CancellationCheck {
  const base = { orderNumber: order.orderNumber, orderStatus: order.status };

  if (CANCELLABLE_STATUSES.includes(order.status)) {
    return {
      ...base,
      cancellable: true,
      explanation: 'the order has not been dispatched yet, so it can be cancelled free of charge',
      refund: refundForCancellation(order),
    };
  }

  const explanations: Partial<Record<OrderStatus, string>> = {
    shipped:
      'the order has already been dispatched. The customer can refuse the delivery, or accept it and return eligible items within the return window',
    out_for_delivery:
      'the order is out for delivery. The customer can refuse the delivery, or accept it and return eligible items within the return window',
    delivered: 'the order has been delivered. Check whether the items can be returned instead',
    cancelled: 'the order is already cancelled',
    returned: 'the order has already been returned',
  };
  return {
    ...base,
    cancellable: false,
    explanation: explanations[order.status] ?? 'the order cannot be cancelled',
  };
}
