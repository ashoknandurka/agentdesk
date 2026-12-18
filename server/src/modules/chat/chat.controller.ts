import type { RequestHandler } from 'express';
import { getCurrentUserId } from '../../utils/currentUser.js';
import { objectIdSchema } from '../../utils/ids.js';
import { respondToAction } from './chatAction.service.js';
import { actionDecisionSchema, sendMessageSchema } from './chat.schemas.js';
import { sendMessage } from './chat.service.js';

// POST /api/chat/:conversationId   body: { message: string }
export const postMessage: RequestHandler = async (req, res) => {
  const conversationId = objectIdSchema.parse(req.params.conversationId);
  const { message } = sendMessageSchema.parse(req.body);

  const result = await sendMessage(getCurrentUserId(req), conversationId, message);
  res.status(201).json(result);
};

// POST /api/chat/:conversationId/actions/:messageId   body: { decision: 'confirm' | 'decline' }
export const postActionDecision: RequestHandler = async (req, res) => {
  const conversationId = objectIdSchema.parse(req.params.conversationId);
  const messageId = objectIdSchema.parse(req.params.messageId);
  const { decision } = actionDecisionSchema.parse(req.body);

  res.json(await respondToAction(getCurrentUserId(req), conversationId, messageId, decision));
};
