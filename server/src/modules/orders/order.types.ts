import { z } from 'zod';

/** Lifecycle of an order. Each step is recorded in statusHistory. */
export const ORDER_STATUSES = [
  'placed',
  'confirmed',
  'packed',
  'shipped',
  'out_for_delivery',
  'delivered',
  'cancelled',
  'returned',
] as const;
export type OrderStatus = (typeof ORDER_STATUSES)[number];

export const PAYMENT_METHODS = ['upi', 'card', 'netbanking', 'wallet', 'cod'] as const;
export type PaymentMethod = (typeof PAYMENT_METHODS)[number];

export const PAYMENT_STATUSES = [
  'paid',
  'cod_pending', // Cash on Delivery: paid when the parcel arrives
  'not_charged', // COD order cancelled before delivery
  'refund_initiated',
  'refunded',
] as const;
export type PaymentStatus = (typeof PAYMENT_STATUSES)[number];

/** Product categories matter for return rules (see order.rules.ts). */
export const PRODUCT_CATEGORIES = [
  'clothing',
  'footwear',
  'electronics',
  'home',
  'books',
  'beauty',
  'innerwear',
  'gift_card',
] as const;
export type ProductCategory = (typeof PRODUCT_CATEGORIES)[number];

export interface OrderItem {
  sku: string;
  name: string;
  category: ProductCategory;
  quantity: number;
  /** Rupees. Whole rupees are enough for this store; real systems often store paise. */
  unitPrice: number;
}

export interface StatusEvent {
  status: OrderStatus;
  at: string;
  note?: string;
}

/** An order as the rest of the app (and the API) sees it. Never includes userId. */
export interface Order {
  orderNumber: string;
  status: OrderStatus;
  items: OrderItem[];
  subtotal: number;
  shippingFee: number;
  codFee: number;
  total: number;
  paymentMethod: PaymentMethod;
  paymentStatus: PaymentStatus;
  refundAmount?: number;
  placedAt: string;
  estimatedDelivery?: string;
  shippedAt?: string;
  deliveredAt?: string;
  cancelledAt?: string;
  cancellationReason?: string;
  carrier?: string;
  trackingNumber?: string;
  shippingCity: string;
  statusHistory: StatusEvent[];
}

/** Short version for lists. */
export interface OrderSummary {
  orderNumber: string;
  status: OrderStatus;
  placedAt: string;
  total: number;
  items: string;
}

/**
 * Order numbers look like ORD1001. Normalised (trimmed, upper-cased) BEFORE the check,
 * so "ord1001 " from a customer or the LLM still works.
 */
export const orderNumberSchema = z
  .string()
  .trim()
  .toUpperCase()
  .regex(/^ORD\d{3,12}$/, 'Order numbers look like ORD1001');
