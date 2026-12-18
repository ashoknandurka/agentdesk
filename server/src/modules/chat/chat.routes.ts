import { Router } from 'express';
import { chatRateLimit } from '../../middleware/rateLimit.js';
import { postActionDecision, postMessage } from './chat.controller.js';

export const chatRouter = Router();

chatRouter.post('/:conversationId', chatRateLimit, postMessage);
chatRouter.post('/:conversationId/actions/:messageId', chatRateLimit, postActionDecision);
