import type { RequestHandler } from 'express';
import { getCurrentUserId } from '../../utils/currentUser.js';
import { objectIdSchema } from '../../utils/ids.js';
import { conversationService } from './conversation.service.js';

/**
 * Controllers are thin: read the request, validate it, call the service, send the response.
 * No business rules here. A ZodError thrown by .parse() becomes a 400 in errorHandler,
 * and Express 5 forwards errors from these async functions to errorHandler automatically.
 */

// POST /api/conversations
export const createConversation: RequestHandler = async (req, res) => {
  const conversation = await conversationService.create(getCurrentUserId(req));
  res.status(201).json({ conversation });
};

// GET /api/conversations
export const listConversations: RequestHandler = async (req, res) => {
  res.json({ conversations: await conversationService.list(getCurrentUserId(req)) });
};

// GET /api/conversations/:id
export const getConversation: RequestHandler = async (req, res) => {
  const id = objectIdSchema.parse(req.params.id);
  res.json(await conversationService.getWithMessages(getCurrentUserId(req), id));
};

// DELETE /api/conversations/:id
export const deleteConversation: RequestHandler = async (req, res) => {
  const id = objectIdSchema.parse(req.params.id);
  await conversationService.remove(getCurrentUserId(req), id);
  res.status(204).end();
};
