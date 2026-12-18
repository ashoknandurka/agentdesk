import { AIMessage, HumanMessage } from '@langchain/core/messages';
import { interrupt, type LangGraphRunnableConfig } from '@langchain/langgraph';
import { logger } from '../../../config/logger.js';
import { orderService } from '../../../modules/orders/order.service.js';
import { AppError } from '../../../utils/AppError.js';
import { getToolContext } from '../../tools/toolkit.js';
import type {
  ConfirmActionInterrupt,
  ConfirmActionResume,
  HandoffResume,
  HumanHandoffInterrupt,
} from '../interrupts.js';
import { HANDOFF_NOTE_PREFIX } from '../messages.js';
import type { SupportStateType, SupportStateUpdate } from '../state.js';

/**
 * HUMAN-IN-THE-LOOP nodes. Each one PAUSES the graph with `interrupt()`.
 *
 * Lifecycle of a pause:
 *  1. The node calls interrupt(value). LangGraph stops the run and saves a checkpoint.
 *     invoke() returns, with the value under `__interrupt__`.
 *  2. Our API tells the browser what we're waiting for and the HTTP request ends.
 *     Nothing is kept in memory: the server could even restart.
 *  3. Later, someone answers: graph.invoke(new Command({ resume: answer }), config).
 *  4. LangGraph loads the checkpoint and runs this node AGAIN FROM THE TOP; this time
 *     interrupt() returns `answer` instead of pausing.
 *
 * Because of step 4, code BEFORE interrupt() must be safe to run twice (no side
 * effects). The actual cancellation therefore lives in the next node (executeAction).
 */

// ---------------------------------------------------------------- 1. confirm an action

export function confirmAction(state: SupportStateType): SupportStateUpdate {
  const action = state.pendingAction;
  if (!action) return {};

  const answer = interrupt<ConfirmActionInterrupt, ConfirmActionResume>({
    type: 'confirm_action',
    action,
  });
  return { actionResult: answer.decision === 'confirm' ? 'confirmed' : 'declined' };
}

/**
 * Does what the customer confirmed. Deterministic: no LLM. The rules are checked AGAIN
 * here (the order may have shipped while we were waiting), and the message is written
 * from the real result, so the customer never reads "cancelled" unless it happened.
 */
export async function executeAction(
  state: SupportStateType,
  config: LangGraphRunnableConfig,
): Promise<SupportStateUpdate> {
  const action = state.pendingAction;
  if (!action) return {};
  const done = (text: string, actionResult: SupportStateType['actionResult']) => ({
    messages: [new AIMessage(text)],
    actionResult,
    pendingAction: null,
    replyModel: 'none',
  });

  if (state.actionResult === 'declined') {
    return done(
      `No problem, I haven't cancelled order ${action.orderNumber}. It will continue as normal.`,
      'declined',
    );
  }

  const { userId } = getToolContext(config);
  try {
    const { refund } = await orderService.cancelOrder(userId, action.orderNumber, action.reason);
    const refundText =
      refund.amount > 0
        ? `A refund of ₹${refund.amount.toLocaleString('en-IN')} has been started to your ${refund.method}. It usually arrives in ${refund.timeline}.`
        : 'Nothing was charged for this Cash on Delivery order, so there is nothing to refund.';
    return done(`Done: order ${action.orderNumber} has been cancelled. ${refundText}`, 'confirmed');
  } catch (error) {
    // A business rule said no: explain. Anything else is a real failure: let it surface.
    if (!(error instanceof AppError) || error.statusCode >= 500) throw error;
    logger.info(
      { orderNumber: action.orderNumber, reason: error.message },
      'Confirmed cancellation was refused',
    );
    return done(`I couldn't cancel order ${action.orderNumber}. ${error.message}`, 'failed');
  }
}

// ---------------------------------------------------------------- 2. human handoff

/**
 * After a ticket is created, a human support agent takes over this conversation.
 * The graph stays paused until the agent clicks "Hand back to AI" in the support dashboard
 * (supportService.handBack). Meanwhile the chat service saves the customer's
 * messages without running the AI.
 */
export function humanHandoff(state: SupportStateType): SupportStateUpdate {
  const ticketNumber = state.handoffTicket;
  if (!ticketNumber) return {};

  const resume = interrupt<HumanHandoffInterrupt, HandoffResume>({
    type: 'human_handoff',
    ticketNumber,
  });

  // Back from the human: add what was said in the meantime to the assistant's memory,
  // plus the agent's note (e.g. "refund approved, 5–7 business days"), so the assistant
  // can use it now AND in later turns. handbackReply (next node) then writes the answer.
  const transcript = resume.transcript.map((m) =>
    m.role === 'user'
      ? new HumanMessage(m.content)
      : new AIMessage(`[Human support agent] ${m.content}`),
  );
  const note = resume.note ? [new AIMessage(`${HANDOFF_NOTE_PREFIX} ${resume.note}`)] : [];
  return { messages: [...transcript, ...note] };
}
