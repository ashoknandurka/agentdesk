import { getWaitingFor, resumeAgent } from '../../ai/responder.js';
import { AppError } from '../../utils/AppError.js';
import { conversationRepository } from '../conversations/conversation.repository.js';
import {
  getOwnedConversation,
  toPublicConversation,
} from '../conversations/conversation.service.js';
import type { Conversation, Message } from '../conversations/conversation.types.js';

/**
 * The customer answered a confirmation (pressed "Confirm cancellation" or "Keep order").
 *
 * Since Phase 9 the agent's graph is PAUSED at an interrupt while it waits for this
 * answer. We check the button belongs to that pause, mark it as used (so a double click
 * can't run twice), and RESUME the graph with the decision. The graph's executeAction
 * node re-checks the rules, cancels (or not), and writes the outcome message.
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
const expired = () =>
  new AppError(
    409,
    'ACTION_EXPIRED',
    'This request has expired. Please ask again to cancel the order.',
  );

export async function respondToAction(
  userId: string,
  conversationId: string,
  messageId: string,
  decision: ActionDecision,
): Promise<ActionResult> {
  await getOwnedConversation(userId, conversationId); // 404 if not yours
  const context = { userId, conversationId };

  const found = await conversationRepository.findMessage(conversationId, messageId);
  const action = found?.message.action;
  if (!found || !action) throw AppError.notFound('Action not found');
  if (action.status === 'expired') throw expired();
  if (action.status !== 'pending') throw alreadyHandled();

  // The graph must still be paused at THIS proposal (not expired, not replaced).
  const waitingFor = await getWaitingFor(context);
  const matches =
    waitingFor?.type === 'confirm_action' && waitingFor.action.orderNumber === action.orderNumber;
  if (!matches || Date.now() - found.createdAt.getTime() > ACTION_TTL_MS) {
    await conversationRepository.setActionStatus(messageId, 'pending', 'expired');
    throw expired();
  }

  // Claim it first: only one click can move it out of 'pending'.
  const claimed = decision === 'confirm' ? 'confirmed' : 'declined';
  if (!(await conversationRepository.setActionStatus(messageId, 'pending', claimed))) {
    throw alreadyHandled();
  }

  let turn;
  try {
    turn = await resumeAgent({ decision }, context);
  } catch (error) {
    // Nothing happened: give the button back so the customer can try again.
    await conversationRepository.setActionStatus(messageId, claimed, 'pending');
    throw error;
  }

  if (turn.actionResult === 'failed') {
    await conversationRepository.setActionStatus(messageId, claimed, 'failed');
  }
  const assistantMessage = await conversationRepository.saveMessage({
    conversationId,
    role: 'assistant',
    content: turn.text,
    metadata: turn.metadata,
  });
  const actionMessage = (await conversationRepository.findMessage(conversationId, messageId))!
    .message;
  const conversation = toPublicConversation(await getOwnedConversation(userId, conversationId));
  return { actionMessage, assistantMessage, conversation };
}
