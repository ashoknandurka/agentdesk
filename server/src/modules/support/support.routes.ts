import { Router, type Request, type RequestHandler } from 'express';
import { chatRateLimit } from '../../middleware/rateLimit.js';
import { currentUser } from '../../utils/currentUser.js';
import {
  agentReplySchema,
  handBackSchema,
  queueQuerySchema,
  statusChangeSchema,
  ticketNumberSchema,
} from './support.schemas.js';
import { supportService, type Staff } from './support.service.js';

/**
 * /api/support: the human support dashboard.
 * Mounted behind requireRole('agent', 'admin') in app.ts: customers get 403.
 */
const staff = (req: Request): Staff => {
  const { id, name } = currentUser(req);
  return { id, name };
};
const ticketNumber = (req: Request) => ticketNumberSchema.parse(req.params.ticketNumber);

// GET /api/support/tickets?view=active|mine|done
const listQueue: RequestHandler = async (req, res) => {
  const { view } = queueQuerySchema.parse(req.query);
  res.json({ tickets: await supportService.listQueue(view, staff(req)) });
};

// GET /api/support/tickets/:ticketNumber
const getTicket: RequestHandler = async (req, res) => {
  res.json(await supportService.getTicketDetail(ticketNumber(req)));
};

// POST /api/support/tickets/:ticketNumber/assign   (assign to me)
const assign: RequestHandler = async (req, res) => {
  await supportService.assign(ticketNumber(req), staff(req));
  res.json(await supportService.getTicketDetail(ticketNumber(req)));
};

// PATCH /api/support/tickets/:ticketNumber/status   body: { status }
const changeStatus: RequestHandler = async (req, res) => {
  const { status } = statusChangeSchema.parse(req.body);
  await supportService.changeStatus(ticketNumber(req), status, staff(req));
  res.json(await supportService.getTicketDetail(ticketNumber(req)));
};

// POST /api/support/tickets/:ticketNumber/replies   body: { message }
const reply: RequestHandler = async (req, res) => {
  const { message } = agentReplySchema.parse(req.body);
  const saved = await supportService.reply(ticketNumber(req), message, staff(req));
  res.status(201).json({ message: saved });
};

// POST /api/support/tickets/:ticketNumber/handback   body: { note? }
const handBack: RequestHandler = async (req, res) => {
  const { note } = handBackSchema.parse(req.body ?? {});
  const message = await supportService.handBack(ticketNumber(req), staff(req), note);
  res.json({ assistantMessage: message });
};

export const supportRouter = Router();
supportRouter.get('/tickets', listQueue);
supportRouter.get('/tickets/:ticketNumber', getTicket);
supportRouter.post('/tickets/:ticketNumber/assign', assign);
supportRouter.patch('/tickets/:ticketNumber/status', changeStatus);
supportRouter.post('/tickets/:ticketNumber/replies', reply);
// Hand-back runs the LLM: same per-user limit as chat.
supportRouter.post('/tickets/:ticketNumber/handback', chatRateLimit, handBack);
