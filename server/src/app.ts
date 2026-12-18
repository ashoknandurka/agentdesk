import cookieParser from 'cookie-parser';
import cors from 'cors';
import express from 'express';
import helmet from 'helmet';
import { pinoHttp } from 'pino-http';
import { env } from './config/env.js';
import { logger } from './config/logger.js';
import { authenticate, requireAuth, requireRole } from './middleware/auth.js';
import { errorHandler } from './middleware/errorHandler.js';
import { notFound } from './middleware/notFound.js';
import { apiRateLimit } from './middleware/rateLimit.js';
import { authRouter } from './modules/auth/auth.routes.js';
import { chatRouter } from './modules/chat/chat.routes.js';
import { conversationRouter } from './modules/conversations/conversation.routes.js';
import { documentRouter } from './modules/documents/document.routes.js';
import { healthRouter } from './modules/health/health.routes.js';
import { supportRouter } from './modules/support/support.routes.js';
import { orderRouter } from './modules/orders/order.routes.js';
import { ticketRouter } from './modules/tickets/ticket.routes.js';

/**
 * Builds the Express app WITHOUT starting it.
 * Keeping "build" (app.ts) separate from "start" (server.ts) lets tests import the app
 * and send requests to it without opening a real port or connecting for real.
 */
export function createApp() {
  const app = express();

  // --- Global middleware (order matters: top to bottom for every request) ---
  app.use(helmet()); // secure HTTP headers
  app.use(cors({ origin: env.CLIENT_ORIGIN, credentials: true })); // only our frontend may call us
  app.use(express.json({ limit: '100kb' })); // parse JSON bodies, reject huge ones
  app.use(cookieParser()); // reads cookies into req.cookies (our session cookie)
  // One short log line per request (and req.log inside handlers).
  app.use(
    pinoHttp({
      logger,
      serializers: {
        req: (req: { id: unknown; method: string; url: string }) => ({
          id: req.id,
          method: req.method,
          url: req.url,
        }),
        res: (res: { statusCode: number }) => ({ statusCode: res.statusCode }),
      },
    }),
  );

  // --- Routes ---
  app.use('/api/health', healthRouter); // no rate limit: hosting platforms poll this
  app.use('/api', apiRateLimit); // every route registered below this line is rate limited
  app.use('/api', authenticate); // sets req.user from the session cookie (never rejects)

  // Public: sign up, log in (and /me, which answers 401 when logged out).
  app.use('/api/auth', authRouter);

  // Logged-in users only. Each service ALSO filters by req.user's id (ownership).
  app.use('/api/conversations', requireAuth, conversationRouter);
  app.use('/api/chat', requireAuth, chatRouter);
  app.use('/api/orders', requireAuth, orderRouter);
  app.use('/api/tickets', requireAuth, ticketRouter);

  // Support staff: the human support dashboard (sees ALL customers' tickets).
  app.use('/api/support', requireRole('agent', 'admin'), supportRouter);

  // Staff only: the knowledge base changes what the assistant tells every customer.
  app.use('/api/documents', requireRole('admin'), documentRouter);

  // --- Fallbacks (must be last) ---
  app.use(notFound);
  app.use(errorHandler);

  return app;
}
