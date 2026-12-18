import { Router } from 'express';
import {
  getCancellationCheck,
  getOrder,
  getReturnEligibility,
  listOrders,
} from './order.controller.js';

export const orderRouter = Router();

orderRouter.get('/', listOrders);
orderRouter.get('/:orderNumber', getOrder);
orderRouter.get('/:orderNumber/return-eligibility', getReturnEligibility);
orderRouter.get('/:orderNumber/cancellation', getCancellationCheck);
