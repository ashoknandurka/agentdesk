import { describe, expect, it } from 'vitest';
import { checkCancellation, checkReturnEligibility } from '../../src/modules/orders/order.rules.js';
import { daysAfterDelivery, makeItem, makeOrder } from '../helpers/orders.js';

/**
 * The business rules are pure functions with an injectable "now", so every boundary
 * (day 10 vs day 11, 47 vs 49 hours) can be tested exactly, without waiting or mocking.
 */
describe('return eligibility', () => {
  const firstItem = (result: ReturnType<typeof checkReturnEligibility>) => result.items[0]!;

  it('allows a change-of-mind return on the last day of the 10-day window, with a ₹99 pickup fee', () => {
    const result = checkReturnEligibility(makeOrder(), 'changed_mind', daysAfterDelivery(10));
    expect(result.anyItemEligible).toBe(true);
    expect(firstItem(result)).toMatchObject({
      eligible: true,
      pickupFee: 99,
      deadline: '2026-12-15',
    });
  });

  it('refuses it one day later, and charges no fee for a refused return', () => {
    const result = checkReturnEligibility(makeOrder(), 'changed_mind', daysAfterDelivery(11));
    expect(firstItem(result)).toMatchObject({ eligible: false, pickupFee: 0 });
    expect(firstItem(result).explanation).toContain('window has closed');
  });

  it('accepts damaged items within 48 hours with free pickup, and refuses them after', () => {
    const order = makeOrder();
    expect(
      firstItem(checkReturnEligibility(order, 'damaged', daysAfterDelivery(47 / 24))),
    ).toMatchObject({ eligible: true, pickupFee: 0 });
    expect(
      firstItem(checkReturnEligibility(order, 'damaged', daysAfterDelivery(49 / 24))).eligible,
    ).toBe(false);
  });

  it('never accepts change-of-mind returns for electronics, but accepts defects within 7 days', () => {
    const order = makeOrder({ items: [makeItem({ category: 'electronics', name: 'Earbuds' })] });
    expect(
      firstItem(checkReturnEligibility(order, 'changed_mind', daysAfterDelivery(1))).eligible,
    ).toBe(false);
    expect(
      firstItem(checkReturnEligibility(order, 'defective', daysAfterDelivery(7))).eligible,
    ).toBe(true);
    expect(
      firstItem(checkReturnEligibility(order, 'defective', daysAfterDelivery(8))).eligible,
    ).toBe(false);
  });

  it('never accepts change-of-mind returns for innerwear or gift cards', () => {
    const order = makeOrder({
      items: [makeItem({ category: 'innerwear' }), makeItem({ sku: 'GC', category: 'gift_card' })],
    });
    const result = checkReturnEligibility(order, 'changed_mind', daysAfterDelivery(1));
    expect(result.anyItemEligible).toBe(false);
  });

  it('decides each item separately in a mixed order', () => {
    const order = makeOrder({
      items: [makeItem(), makeItem({ sku: 'EB', category: 'electronics' })],
    });
    const result = checkReturnEligibility(order, 'changed_mind', daysAfterDelivery(2));
    expect(result.items.map((i) => i.eligible)).toEqual([true, false]);
    expect(result.anyItemEligible).toBe(true);
  });

  it.each(['placed', 'shipped', 'out_for_delivery', 'cancelled'] as const)(
    'refuses returns for an order that is %s',
    (status) => {
      const order = makeOrder({ status, deliveredAt: undefined });
      expect(checkReturnEligibility(order, 'damaged').anyItemEligible).toBe(false);
    },
  );
});

describe('cancellation', () => {
  it.each(['placed', 'confirmed', 'packed'] as const)('allows cancelling a %s order', (status) => {
    expect(checkCancellation(makeOrder({ status })).cancellable).toBe(true);
  });

  it.each(['shipped', 'out_for_delivery', 'delivered', 'cancelled', 'returned'] as const)(
    'refuses cancelling a %s order',
    (status) => {
      expect(checkCancellation(makeOrder({ status })).cancellable).toBe(false);
    },
  );

  it('refunds the full amount to the original payment method, with its timeline', () => {
    const check = checkCancellation(
      makeOrder({ status: 'confirmed', paymentMethod: 'card', total: 2499 }),
    );
    expect(check.refund).toEqual({
      amount: 2499,
      method: 'original payment method (debit/credit card)',
      timeline: '5 to 7 business days',
    });
  });

  it('has nothing to refund for Cash on Delivery', () => {
    const check = checkCancellation(makeOrder({ status: 'packed', paymentMethod: 'cod' }));
    expect(check.refund).toMatchObject({ amount: 0, timeline: null });
  });
});
