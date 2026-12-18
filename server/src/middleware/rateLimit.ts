import { rateLimit, type RateLimitExceededEventHandler } from 'express-rate-limit';
import { AppError } from '../utils/AppError.js';

/**
 * Rate limiters count requests per client (by IP for now; per user after Phase 10).
 * Chat gets a tighter limit because from Phase 4 every message costs an LLM call,
 * and free-tier LLMs have their own per-minute limits we must stay under.
 */
const passToErrorHandler =
  (message: string): RateLimitExceededEventHandler =>
  (_req, _res, next) =>
    next(AppError.tooManyRequests(message));

export const apiRateLimit = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 300,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  handler: passToErrorHandler('Too many requests, please try again later'),
});

export const chatRateLimit = rateLimit({
  windowMs: 60 * 1000,
  limit: 10,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  handler: passToErrorHandler('You are sending messages too quickly. Please wait a minute.'),
});

/** Uploads are expensive (embedding every chunk), so they get their own small budget. */
export const uploadRateLimit = rateLimit({
  windowMs: 60 * 60 * 1000,
  limit: 30,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  handler: passToErrorHandler('Too many uploads. Please try again later.'),
});
