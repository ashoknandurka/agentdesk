import type { ErrorRequestHandler } from 'express';
import { ZodError, z } from 'zod';
import { isProduction } from '../config/env.js';
import { AppError } from '../utils/AppError.js';

/**
 * The single place that turns errors into HTTP responses.
 * Express 5 forwards errors from async route handlers here automatically
 * (no try/catch or asyncHandler wrapper needed in controllers).
 *
 * Response shape is always: { error: { code, message, details? } }
 */
export const errorHandler: ErrorRequestHandler = (err, req, res, _next) => {
  if (err instanceof AppError) {
    res.status(err.statusCode).json({ error: { code: err.code, message: err.message } });
    return;
  }

  if (err instanceof ZodError) {
    res.status(400).json({
      error: {
        code: 'VALIDATION_ERROR',
        // The first problem, in words the UI can show directly ("Message cannot be empty")
        message: err.issues[0]?.message ?? 'Invalid request',
        details: z.flattenError(err),
      },
    });
    return;
  }

  // Malformed JSON body, payload too large, etc. (errors raised by express.json())
  if (typeof err?.status === 'number' && err.status >= 400 && err.status < 500) {
    res.status(err.status).json({ error: { code: 'BAD_REQUEST', message: err.message } });
    return;
  }

  // Unexpected error = a bug. Log everything, reveal nothing to the client in production.
  req.log.error({ err }, 'Unhandled error');
  res.status(500).json({
    error: {
      code: 'INTERNAL_ERROR',
      message: isProduction ? 'Something went wrong' : String(err?.message ?? err),
    },
  });
};
