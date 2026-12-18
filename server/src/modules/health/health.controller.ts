import type { RequestHandler } from 'express';
import { pingDB } from '../../config/db.js';

/**
 * GET /api/health
 * Used by you (is everything up?), by the frontend, and later by the hosting
 * platform to decide whether the server is healthy.
 */
export const getHealth: RequestHandler = async (_req, res) => {
  const dbUp = await pingDB();

  res.status(dbUp ? 200 : 503).json({
    status: dbUp ? 'ok' : 'degraded',
    db: dbUp ? 'connected' : 'disconnected',
    uptimeSeconds: Math.round(process.uptime()),
    timestamp: new Date().toISOString(),
  });
};
