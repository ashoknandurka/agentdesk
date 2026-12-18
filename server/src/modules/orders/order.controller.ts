import type { RequestHandler } from 'express';
import { getCurrentUserId } from '../../utils/currentUser.js';
import { returnEligibilityQuerySchema } from './order.schemas.js';
import { orderService } from './order.service.js';

/**
 * Plain REST endpoints over the SAME service the AI tools use.
 * (A cancel button goes through the chat confirmation flow in this phase.)
 */

// GET /api/orders
export const listOrders: RequestHandler = async (req, res) => {
  res.json({ orders: await orderService.listOrders(getCurrentUserId(req)) });
};

// GET /api/orders/:orderNumber
export const getOrder: RequestHandler = async (req, res) => {
  res.json({
    order: await orderService.getOrder(getCurrentUserId(req), String(req.params.orderNumber)),
  });
};

// GET /api/orders/:orderNumber/return-eligibility?reason=changed_mind
export const getReturnEligibility: RequestHandler = async (req, res) => {
  const { reason } = returnEligibilityQuerySchema.parse(req.query);
  res.json({
    eligibility: await orderService.checkReturn(
      getCurrentUserId(req),
      String(req.params.orderNumber),
      reason,
    ),
  });
};

// GET /api/orders/:orderNumber/cancellation
export const getCancellationCheck: RequestHandler = async (req, res) => {
  res.json({
    cancellation: await orderService.checkCancellation(
      getCurrentUserId(req),
      String(req.params.orderNumber),
    ),
  });
};
