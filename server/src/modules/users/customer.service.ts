import { AppError } from '../../utils/AppError.js';
import { orderService } from '../orders/order.service.js';
import type { OrderSummary } from '../orders/order.types.js';
import { ticketService } from '../tickets/ticket.service.js';
import { UserModel, type UserDoc } from './user.model.js';

export interface CustomerProfile {
  firstName: string;
  name: string;
  /** Masked: the assistant only needs to recognise it, not read it out. */
  email: string;
  memberSince: string;
  totalOrders: number;
  recentOrders: OrderSummary[];
  openTickets: number;
}

/** "priya.sharma@example.com" → "p***@example.com" */
export function maskEmail(email: string): string {
  const [local = '', domain = ''] = email.split('@');
  return `${local.charAt(0)}***@${domain}`;
}

/**
 * Customer lookup: the CURRENT customer's own profile and recent orders.
 * There is deliberately no "look up another customer" function for the assistant.
 * Data minimisation: we only pass what the assistant needs (no phone, masked email),
 * because everything a tool returns is sent to the LLM provider.
 */
export async function getCustomerProfile(userId: string): Promise<CustomerProfile> {
  const user = await UserModel.findById(userId).lean<UserDoc>();
  if (!user) throw AppError.notFound('Customer account not found');

  const [recentOrders, totalOrders, openTickets] = await Promise.all([
    orderService.listOrders(userId, 5),
    orderService.countOrders(userId),
    ticketService.countOpen(userId),
  ]);

  return {
    firstName: user.name.split(' ')[0] ?? user.name,
    name: user.name,
    email: maskEmail(user.email),
    memberSince: user.createdAt.toISOString().slice(0, 10),
    totalOrders,
    recentOrders,
    openTickets,
  };
}
