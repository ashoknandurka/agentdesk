import { tool } from '@langchain/core/tools';
import { z } from 'zod';
import { PAYMENT_METHOD_LABELS, RETURN_REASONS } from '../../modules/orders/order.rules.js';
import { orderService } from '../../modules/orders/order.service.js';
import type { Order } from '../../modules/orders/order.types.js';
import { TICKET_CATEGORIES } from '../../modules/tickets/ticket.types.js';
import { ticketService } from '../../modules/tickets/ticket.service.js';
import { getCustomerProfile } from '../../modules/users/customer.service.js';
import { getToolContext, runTool } from './toolkit.js';

/**
 * THE AGENT'S TOOLS.
 *
 * A tool = name + description + input schema (what the LLM sees) + a function (what our
 * server runs). The LLM never runs anything: it only asks "call X with these arguments".
 * LangGraph's ToolNode runs the function and hands the result back to the LLM.
 *
 * Each tool is a THIN wrapper: validation, ownership checks and business rules live in
 * the services, shared with the REST API.
 *
 * Input schemas are kept simple (plain strings, enums) because the provider converts
 * them to its own format. Stricter checks (the order-number format) run inside, so a
 * bad value becomes a friendly error the model can relay instead of a crash.
 */

const date = (iso?: string) => iso?.slice(0, 10);

/** What the LLM gets to see about an order: only what it needs to answer. */
function orderForModel(order: Order) {
  return {
    orderNumber: order.orderNumber,
    status: order.status,
    placedOn: date(order.placedAt),
    items: order.items.map((i) => ({
      name: i.name,
      category: i.category,
      quantity: i.quantity,
      price: i.unitPrice,
    })),
    totalPaid: order.total,
    paymentMethod: PAYMENT_METHOD_LABELS[order.paymentMethod],
    paymentStatus: order.paymentStatus,
    ...(order.refundAmount ? { refundAmount: order.refundAmount } : {}),
    shippingCity: order.shippingCity,
    estimatedDelivery: date(order.estimatedDelivery),
    shippedOn: date(order.shippedAt),
    deliveredOn: date(order.deliveredAt),
    cancelledOn: date(order.cancelledAt),
    carrier: order.carrier,
    trackingNumber: order.trackingNumber,
    history: order.statusHistory.map(
      (e) => `${date(e.at)}: ${e.status}${e.note ? ` (${e.note})` : ''}`,
    ),
  };
}

const orderNumberInput = z
  .string()
  .max(20)
  .describe('The order number the customer gave, e.g. ORD1001');

// ------------------------------------------------------------ 1. order status

export const getOrderStatus = tool(
  (input, config) =>
    runTool('get_order_status', async () => {
      const { userId } = getToolContext(config);
      return { data: orderForModel(await orderService.getOrder(userId, input.orderNumber)) };
    }),
  {
    name: 'get_order_status',
    description:
      "Look up one of the current customer's orders: status, items, amounts, payment, delivery dates, carrier and tracking number. Use it for any question about a specific order.",
    schema: z.object({ orderNumber: orderNumberInput }),
    responseFormat: 'content_and_artifact',
  },
);

// ------------------------------------------------------------ 2. return eligibility

export const checkReturnEligibility = tool(
  (input, config) =>
    runTool('check_return_eligibility', async () => {
      const { userId } = getToolContext(config);
      const reason = input.reason ?? 'changed_mind';
      return { data: await orderService.checkReturn(userId, input.orderNumber, reason) };
    }),
  {
    name: 'check_return_eligibility',
    description:
      'Check, item by item, whether a delivered order can be returned, the deadline and any pickup fee. The rules depend on the reason, so ask the customer why they want to return if it is not clear. This only CHECKS; it does not start a return.',
    schema: z.object({
      orderNumber: orderNumberInput,
      reason: z
        .enum(RETURN_REASONS)
        .optional()
        .describe(
          'Why the customer wants to return it. If unknown, leave empty (treated as changed_mind).',
        ),
    }),
    responseFormat: 'content_and_artifact',
  },
);

// ------------------------------------------------------------ 3. cancellation request

export const requestOrderCancellation = tool(
  (input, config) =>
    runTool('request_order_cancellation', async () => {
      const { userId } = getToolContext(config);
      const check = await orderService.checkCancellation(userId, input.orderNumber);
      if (!check.cancellable) return { data: { ...check, cancelled: false } };

      const refund = check.refund;
      const refundText =
        refund && refund.amount > 0
          ? `Refund of ₹${refund.amount.toLocaleString('en-IN')} to your ${refund.method}. It starts as soon as you confirm and usually arrives in ${refund.timeline}.`
          : 'Nothing to refund: no payment was taken (Cash on Delivery).';
      return {
        data: {
          ...check,
          cancelled: false,
          nextStep:
            'NOT cancelled yet. A "Confirm cancellation" button is shown to the customer under your reply. Explain what will happen (refund details) and ask them to press the button to confirm, or "Keep order" to change their mind. Never say the order is cancelled.',
        },
        // Read by our code after the run (not by the model): becomes the confirm button.
        proposedAction: {
          type: 'cancel_order',
          orderNumber: check.orderNumber,
          ...(input.reason ? { reason: input.reason } : {}),
          summary: `Cancel order ${check.orderNumber}. ${refundText}`,
        },
      };
    }),
  {
    name: 'request_order_cancellation',
    description:
      "Start cancelling one of the customer's orders. Checks the cancellation rules and, if allowed, asks the CUSTOMER to confirm with a button. It never cancels by itself. Use it only when the customer clearly asks to cancel.",
    schema: z.object({
      orderNumber: orderNumberInput,
      reason: z
        .string()
        .max(300)
        .optional()
        .describe("The customer's reason, in their words, if given"),
    }),
    responseFormat: 'content_and_artifact',
  },
);

// ------------------------------------------------------------ 4. customer lookup

export const getCustomer = tool(
  (_input, config) =>
    runTool('get_customer_profile', async () => {
      const { userId } = getToolContext(config);
      return { data: await getCustomerProfile(userId) };
    }),
  {
    name: 'get_customer_profile',
    description:
      'Get the current customer\'s own account summary: name, member since, number of orders, their 5 most recent orders (number, date, status, total, items) and open support tickets. Use it when the customer doesn\'t know or didn\'t give an order number, or refers to an order vaguely ("my last order", "the shoes").',
    schema: z.object({}),
    responseFormat: 'content_and_artifact',
  },
);

// ------------------------------------------------------------ 5. support ticket

export const createSupportTicket = tool(
  (input, config) =>
    runTool('create_support_ticket', async () => {
      const { userId, conversationId } = getToolContext(config);
      const { ticket, created } = await ticketService.create({
        userId,
        conversationId,
        orderNumber: input.orderNumber || undefined,
        category: input.category,
        subject: input.subject,
        description: input.description,
        createdBy: 'ai_assistant',
      });
      return {
        data: {
          ticketNumber: ticket.ticketNumber,
          status: ticket.status,
          priority: ticket.priority,
          alreadyExisted: !created,
          note: created
            ? 'Ticket created. A human support agent will follow up.'
            : 'An open ticket for this issue already exists in this conversation; no new ticket was created.',
        },
      };
    }),
  {
    name: 'create_support_ticket',
    description:
      'Hand the issue to the human support team by creating a ticket. Use it when the customer asks for a human, for payment problems (double charge, missing refund), damaged/wrong items, or when you cannot solve the problem with the other tools. Collect a short description of the problem first. Never create more than one ticket for the same issue.',
    schema: z.object({
      category: z
        .enum(TICKET_CATEGORIES)
        .describe(
          'payment: charges, refunds not received. return: returns, exchanges, and damaged, defective or poor-quality items. delivery: late, lost or wrongly delivered parcels. order: other problems with an order. cancellation, account, or other.',
        ),
      subject: z
        .string()
        .min(5)
        .max(150)
        .describe('One-line summary, e.g. "Charged twice for ORD1002"'),
      description: z
        .string()
        .min(10)
        .max(2000)
        .describe(
          'What happened, in a few sentences, with the facts the customer gave (amounts, dates). Never include card numbers, CVV or OTPs.',
        ),
      orderNumber: z.string().max(20).optional().describe('Related order number, if any'),
    }),
    responseFormat: 'content_and_artifact',
  },
);

/** Every tool the support agent may use. */
export const supportTools = [
  getOrderStatus,
  checkReturnEligibility,
  requestOrderCancellation,
  getCustomer,
  createSupportTicket,
];
