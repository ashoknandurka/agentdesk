import type { Order, OrderItem } from '../../src/modules/orders/order.types.js';

/** A valid order with sensible defaults; override only what a test cares about. */
export function makeOrder(overrides: Partial<Order> = {}): Order {
  return {
    orderNumber: 'ORD9001',
    status: 'delivered',
    items: [makeItem()],
    subtotal: 999,
    shippingFee: 0,
    codFee: 0,
    total: 999,
    paymentMethod: 'upi',
    paymentStatus: 'paid',
    placedAt: '2026-12-01T10:00:00.000Z',
    deliveredAt: '2026-12-05T10:00:00.000Z',
    shippingCity: 'Pune',
    statusHistory: [],
    ...overrides,
  };
}

export function makeItem(overrides: Partial<OrderItem> = {}): OrderItem {
  return {
    sku: 'TS-001',
    name: 'Cotton T-Shirt',
    category: 'clothing',
    quantity: 1,
    unitPrice: 999,
    ...overrides,
  };
}

/** `days` after the order's delivery time (fractional days allowed). */
export const daysAfterDelivery = (days: number, deliveredAt = '2026-12-05T10:00:00.000Z') =>
  new Date(new Date(deliveredAt).getTime() + days * 24 * 60 * 60 * 1000);
