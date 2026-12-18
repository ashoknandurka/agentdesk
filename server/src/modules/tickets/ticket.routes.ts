import { Router, type RequestHandler } from 'express';
import { getCurrentUserId } from '../../utils/currentUser.js';
import { ticketService } from './ticket.service.js';

// GET /api/tickets → the current customer's tickets
const listMyTickets: RequestHandler = async (req, res) => {
  res.json({ tickets: await ticketService.listMine(getCurrentUserId(req)) });
};

export const ticketRouter = Router();
ticketRouter.get('/', listMyTickets);
