import { Router } from 'express';
import { chatRateLimit } from '../../middleware/rateLimit.js';
import { postMessage } from './chat.controller.js';

export const chatRouter = Router();

chatRouter.post('/:conversationId', chatRateLimit, postMessage);
