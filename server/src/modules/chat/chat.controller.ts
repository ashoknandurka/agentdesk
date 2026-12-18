import type { RequestHandler } from 'express';
import { getCurrentUserId } from '../../utils/currentUser.js';
import { objectIdSchema } from '../../utils/ids.js';
import { sendMessageSchema } from './chat.schemas.js';
import { sendMessage } from './chat.service.js';

// POST /api/chat/:conversationId   body: { message: string }
export const postMessage: RequestHandler = async (req, res) => {
  const conversationId = objectIdSchema.parse(req.params.conversationId);
  const { message } = sendMessageSchema.parse(req.body);

  const result = await sendMessage(getCurrentUserId(req), conversationId, message);
  res.status(201).json(result);
};
