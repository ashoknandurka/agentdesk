import type { RequestHandler } from 'express';
import { AppError } from '../utils/AppError.js';

/** Runs when no route matched. Passes a 404 AppError to the error handler. */
export const notFound: RequestHandler = (req, _res, next) => {
  next(AppError.notFound(`Route ${req.method} ${req.originalUrl} not found`));
};
