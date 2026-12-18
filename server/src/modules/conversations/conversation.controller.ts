import type { RequestHandler } from 'express';
import { getCurrentUserId } from '../../utils/currentUser.js';
import { objectIdSchema } from '../../utils/ids.js';
import { conversationService } from './conversation.service.js';

/**
 * Controllers are thin: read the request, validate it, call the service, send the response.
 * No business rules here. A ZodError thrown by .parse() becomes a 400 in errorHandler.
 */

// POST /api/conversations
export const createConversation: RequestHandler = (req, res) => {
  const conversation = conversationService.create(getCurrentUserId(req));
  res.status(201).json({ conversation });
};

// GET /api/conversations
export const listConversations: RequestHandler = (req, res) => {
  res.json({ conversations: conversationService.list(getCurrentUserId(req)) });
};

// GET /api/conversations/:id
export const getConversation: RequestHandler = (req, res) => {
  const id = objectIdSchema.parse(req.params.id);
  res.json(conversationService.getWithMessages(getCurrentUserId(req), id));
};

// DELETE /api/conversations/:id
export const deleteConversation: RequestHandler = (req, res) => {
  const id = objectIdSchema.parse(req.params.id);
  conversationService.remove(getCurrentUserId(req), id);
  res.status(204).end();
};
