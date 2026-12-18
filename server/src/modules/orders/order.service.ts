import type { ClientSession } from 'mongoose';
import { AppError } from '../../utils/AppError.js';
import { OrderModel, type OrderDoc } from './order.model.js';
import {
  CANCELLABLE_STATUSES,
  checkCancellation,
  checkReturnEligibility,
  refundForCancellation,
  type CancellationCheck,
  type RefundPlan,
  type ReturnEligibility,
  type ReturnReason,
} from './order.rules.js';
import { orderNumberSchema, type Order, type OrderSummary } from './order.types.js';

/**
 * Order use cases. Used by BOTH the REST API (order.controller.ts) and the AI tools
 * (ai/tools/orderTools.ts), so every rule and ownership check is written once.
 *
 * Every function takes the CURRENT user's id from the server and puts it in the query:
 * someone else's order is "not found", exactly like an order that doesn't exist.
 */

const iso = (date?: Date) => date?.toISOString();

function toOrder(doc: OrderDoc): Order {
  return {
    orderNumber: doc.orderNumber,
    status: doc.status,
    items: doc.items.map(({ sku, name, category, quantity, unitPrice }) => ({
      sku,
      name,
      category,
      quantity,
      unitPrice,
    })),
    subtotal: doc.subtotal,
    shippingFee: doc.shippingFee,
    codFee: doc.codFee,
    total: doc.total,
    paymentMethod: doc.paymentMethod,
    paymentStatus: doc.paymentStatus,
    refundAmount: doc.refundAmount,
    placedAt: doc.placedAt.toISOString(),
    estimatedDelivery: iso(doc.estimatedDelivery),
    shippedAt: iso(doc.shippedAt),
    deliveredAt: iso(doc.deliveredAt),
    cancelledAt: iso(doc.cancelledAt),
    cancellationReason: doc.cancellationReason,
    carrier: doc.carrier,
    trackingNumber: doc.trackingNumber,
    shippingCity: doc.shippingCity,
    statusHistory: doc.statusHistory.map(({ status, at, note }) => ({
      status,
      at: at.toISOString(),
      ...(note ? { note } : {}),
    })),
  };
}

export const toOrderSummary = (order: Order): OrderSummary => ({
  orderNumber: order.orderNumber,
  status: order.status,
  placedAt: order.placedAt,
  total: order.total,
  items: order.items.map((i) => (i.quantity > 1 ? `${i.name} ×${i.quantity}` : i.name)).join(', '),
});

async function findOwnedOrder(userId: string, rawOrderNumber: string): Promise<Order> {
  const orderNumber = orderNumberSchema.parse(rawOrderNumber); // ZodError → 400
  const doc = await OrderModel.findOne({ orderNumber, userId }).lean<OrderDoc>();
  if (!doc) throw AppError.notFound(`We couldn't find order ${orderNumber} on your account`);
  return toOrder(doc);
}

export interface CancellationResult {
  order: Order;
  refund: RefundPlan;
}

export const orderService = {
  getOrder: findOwnedOrder,

  async listOrders(userId: string, limit = 20): Promise<OrderSummary[]> {
    const docs = await OrderModel.find({ userId })
      .sort({ placedAt: -1 })
      .limit(limit)
      .lean<OrderDoc[]>();
    return docs.map((doc) => toOrderSummary(toOrder(doc)));
  },

  async countOrders(userId: string): Promise<number> {
    return OrderModel.countDocuments({ userId });
  },

  async checkReturn(
    userId: string,
    orderNumber: string,
    reason: ReturnReason,
  ): Promise<ReturnEligibility> {
    return checkReturnEligibility(await findOwnedOrder(userId, orderNumber), reason);
  },

  async checkCancellation(userId: string, orderNumber: string): Promise<CancellationCheck> {
    return checkCancellation(await findOwnedOrder(userId, orderNumber));
  },

  /**
   * Really cancels the order. Only called after the CUSTOMER confirmed (never directly
   * by the LLM; see chat.service respondToAction).
   *
   * The rule ("only before dispatch") is part of the update's filter, so the check and
   * the change happen in ONE atomic operation. If the warehouse ships the order a
   * millisecond earlier, the filter no longer matches and nothing is changed.
   */
  async cancelOrder(
    userId: string,
    rawOrderNumber: string,
    reason: string | undefined,
    session?: ClientSession,
  ): Promise<CancellationResult> {
    const current = await findOwnedOrder(userId, rawOrderNumber);
    const check = checkCancellation(current);
    if (!check.cancellable)
      throw new AppError(
        409,
        'NOT_CANCELLABLE',
        `Order ${current.orderNumber} can't be cancelled: ${check.explanation}.`,
      );

    const refund = refundForCancellation(current);
    const now = new Date();
    const doc = await OrderModel.findOneAndUpdate(
      { orderNumber: current.orderNumber, userId, status: { $in: CANCELLABLE_STATUSES } },
      {
        $set: {
          status: 'cancelled',
          cancelledAt: now,
          cancellationReason: reason?.slice(0, 500) || 'Cancelled by customer',
          paymentStatus: current.paymentMethod === 'cod' ? 'not_charged' : 'refund_initiated',
          ...(refund.amount > 0 ? { refundAmount: refund.amount } : {}),
        },
        $push: { statusHistory: { status: 'cancelled', at: now, note: 'Cancelled by customer' } },
      },
      { returnDocument: 'after', session },
    ).lean<OrderDoc>();

    if (!doc) {
      throw new AppError(
        409,
        'NOT_CANCELLABLE',
        `Order ${current.orderNumber} changed status and can no longer be cancelled.`,
      );
    }
    return { order: toOrder(doc), refund };
  },
};
