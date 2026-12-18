import { ipKeyGenerator, rateLimit, type RateLimitExceededEventHandler } from 'express-rate-limit';
import type { Request } from 'express';
import { env } from '../config/env.js';
import { AppError } from '../utils/AppError.js';

/**
 * Rate limiters count requests per client: per USER when logged in (so people sharing
 * one IP, like an office, don't block each other), otherwise per IP.
 * Chat gets a tighter limit because from Phase 4 every message costs an LLM call,
 * and free-tier LLMs have their own per-minute limits we must stay under.
 */
const passToErrorHandler =
  (message: string): RateLimitExceededEventHandler =>
  (_req, _res, next) =>
    next(AppError.tooManyRequests(message));

/** Logged in → the user id; otherwise the IP (IPv6 addresses grouped per /56 network). */
const userOrIp = (req: Request) => req.user?.id ?? ipKeyGenerator(req.ip ?? 'unknown');

export const apiRateLimit = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: env.RATE_LIMIT_API_PER_15MIN,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  handler: passToErrorHandler('Too many requests, please try again later'),
});

export const chatRateLimit = rateLimit({
  windowMs: 60 * 1000,
  limit: env.RATE_LIMIT_CHAT_PER_MIN,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  keyGenerator: userOrIp,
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

/**
 * Login and sign-up: slows down password guessing. Only FAILED attempts count, so a
 * user who logs in normally is never blocked. (Per IP: there is no user yet.)
 */
export const authRateLimit = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 10,
  skipSuccessfulRequests: true,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  handler: passToErrorHandler('Too many attempts. Please wait 15 minutes and try again.'),
});
