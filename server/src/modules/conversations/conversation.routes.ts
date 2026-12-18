import { Router } from 'express';
import {
  createConversation,
  deleteConversation,
  getConversation,
  listConversations,
} from './conversation.controller.js';

export const conversationRouter = Router();

conversationRouter.post('/', createConversation);
conversationRouter.get('/', listConversations);
conversationRouter.get('/:id', getConversation);
conversationRouter.delete('/:id', deleteConversation);
