import mongoose from 'mongoose';
import { AppError } from '../../utils/AppError.js';
import { conversationRepository } from '../conversations/conversation.repository.js';
import {
  getOwnedConversation,
  toPublicConversation,
} from '../conversations/conversation.service.js';
import type { Conversation, Message } from '../conversations/conversation.types.js';
import { orderService } from '../orders/order.service.js';

/**
 * HUMAN CONFIRMATION for actions the assistant proposed.
 *
 * The LLM can only PROPOSE "cancel ORD1003" (a button appears under its reply).
 * The order is cancelled here, by our code, and only after the CUSTOMER pressed
 * "Confirm". The rules are checked again at that moment, because the order may have
 * shipped since the proposal.
 *
 * The outcome message is written by our code from the backend result, so the customer
 * never reads "cancelled" unless the database update really succeeded.
 */

/** A proposal older than this must be asked for again (the facts may have changed). */
const ACTION_TTL_MS = 30 * 60 * 1000;

export type ActionDecision = 'confirm' | 'decline';

export interface ActionResult {
  /** The message that carried the buttons, with its new action status. */
  actionMessage: Message;
  /** The assistant's outcome message. */
  assistantMessage: Message;
  conversation: Conversation;
}

const alreadyHandled = () =>
  new AppError(409, 'ACTION_ALREADY_HANDLED', 'This request has already been handled.');

export async function respondToAction(
  userId: string,
  conversationId: string,
  messageId: string,
  decision: ActionDecision,
): Promise<ActionResult> {
  const startedAt = Date.now();
  await getOwnedConversation(userId, conversationId); // 404 if not yours

  const found = await conversationRepository.findMessage(conversationId, messageId);
  const action = found?.message.action;
  if (!found || !action) throw AppError.notFound('Action not found');
  if (action.status !== 'pending') throw alreadyHandled();
  const { orderNumber } = action;

  if (Date.now() - found.createdAt.getTime() > ACTION_TTL_MS) {
    await conversationRepository.settleAction(messageId, 'expired');
    throw new AppError(
      409,
      'ACTION_EXPIRED',
      'This request has expired. Please ask again to cancel the order.',
    );
  }

  /**
   * In ONE transaction: mark the action settled, do the work, save the outcome message.
   * If anything throws, none of it is saved. The settle filter only matches a still-pending
   * action, so a double click (or a second tab) can't cancel twice.
   */
  const settle = (
    status: 'confirmed' | 'declined' | 'failed',
    work: (session: mongoose.ClientSession) => Promise<string>,
  ) =>
    mongoose.connection.transaction(async (session) => {
      const actionMessage = await conversationRepository.settleAction(messageId, status, session);
      if (!actionMessage) throw alreadyHandled();
      const content = await work(session);
      const assistantMessage = await conversationRepository.appendAssistantMessage(
        {
          conversationId,
          content,
          metadata: {
            model: 'none',
            latencyMs: Date.now() - startedAt,
            intent: 'CANCEL_ORDER',
            orderId: orderNumber,
          },
        },
        session,
      );
      return { actionMessage, assistantMessage };
    });

  let messages: Pick<ActionResult, 'actionMessage' | 'assistantMessage'>;
  if (decision === 'decline') {
    messages = await settle(
      'declined',
      async () =>
        `No problem, I haven't cancelled order ${orderNumber}. It will continue as normal.`,
    );
  } else {
    try {
      messages = await settle('confirmed', async (session) => {
        const { refund } = await orderService.cancelOrder(
          userId,
          orderNumber,
          action.reason,
          session,
        );
        const refundText =
          refund.amount > 0
            ? `A refund of ₹${refund.amount.toLocaleString('en-IN')} has been started to your ${refund.method}. It usually arrives in ${refund.timeline}.`
            : 'Nothing was charged for this Cash on Delivery order, so there is nothing to refund.';
        return `Done: order ${orderNumber} has been cancelled. ${refundText}`;
      });
    } catch (error) {
      // A business rule said no (e.g. it shipped since the proposal): tell the customer why.
      if (
        !(error instanceof AppError) ||
        error.code === 'ACTION_ALREADY_HANDLED' ||
        error.statusCode >= 500
      ) {
        throw error;
      }
      messages = await settle(
        'failed',
        async () => `I couldn't cancel order ${orderNumber}. ${error.message}`,
      );
    }
  }

  const conversation = toPublicConversation(await getOwnedConversation(userId, conversationId));
  return { ...messages, conversation };
}
