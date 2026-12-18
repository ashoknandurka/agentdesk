import { beforeAll, describe, expect, it, vi } from 'vitest';
import { TicketModel } from '../../src/modules/tickets/ticket.model.js';
import { ticketService } from '../../src/modules/tickets/ticket.service.js';
import { DEMO_CUSTOMER_ID } from '../../src/scripts/demoAccounts.js';
import { loginAs } from '../helpers/api.js';
import { newConversation, sendChat } from '../helpers/chat.js';
import { fakeLlm } from '../helpers/fakeLlm.js';

type Agent = Awaited<ReturnType<typeof loginAs>>;
let agent: Agent;
let admin: Agent;

/** A ticket from an escalated chat: the AI is paused, waiting for a human. */
async function escalatedTicket(subject: string): Promise<string> {
  const priya = await loginAs('priya');
  const id = await newConversation(priya);
  fakeLlm.classifyAs('HUMAN_ESCALATION');
  fakeLlm.reply(
    fakeLlm.toolCall('create_support_ticket', {
      category: 'other',
      subject,
      description: 'The customer asked to speak to a person.',
    }),
    'A support agent will reply here.',
  );
  await sendChat(priya, id, 'I want to talk to a person');
  const { tickets } = (await agent.get('/api/support/tickets').expect(200)).body;
  return tickets.find((t: { subject: string }) => t.subject === subject).ticketNumber;
}

/** A ticket without a chat (e.g. created by email): no AI involved. */
async function plainTicket(subject: string): Promise<string> {
  const { ticket } = await ticketService.create({
    userId: DEMO_CUSTOMER_ID,
    category: 'account',
    subject,
    description: 'Created outside the chat for this test.',
    createdBy: 'customer',
  });
  return ticket.ticketNumber;
}

const setStatus = (user: Agent, ticket: string, status: string) =>
  user.patch(`/api/support/tickets/${ticket}/status`).send({ status });

beforeAll(async () => {
  agent = await loginAs('agent');
  admin = await loginAs('admin');
});

describe('queue', () => {
  it('shows open tickets with the customer, and flags customers waiting for a human', async () => {
    const ticket = await escalatedTicket('Waiting customer');
    const { tickets } = (await agent.get('/api/support/tickets?view=active').expect(200)).body;
    expect(tickets.find((t: { ticketNumber: string }) => t.ticketNumber === ticket)).toMatchObject({
      customerName: 'Priya Sharma',
      aiPaused: true,
      awaitingReply: true,
    });
  });

  it('"mine" shows only tickets assigned to me', async () => {
    const ticket = await plainTicket('Assigned to the agent');
    await agent.post(`/api/support/tickets/${ticket}/assign`).expect(200);
    const mine = (await agent.get('/api/support/tickets?view=mine').expect(200)).body.tickets;
    const adminMine = (await admin.get('/api/support/tickets?view=mine').expect(200)).body.tickets;
    expect(mine.map((t: { ticketNumber: string }) => t.ticketNumber)).toContain(ticket);
    expect(adminMine.map((t: { ticketNumber: string }) => t.ticketNumber)).not.toContain(ticket);
  });
});

describe('ticket lifecycle (state machine)', () => {
  it('allows valid moves, refuses invalid ones, and records who did what', async () => {
    const ticket = await plainTicket('Lifecycle');
    await setStatus(agent, ticket, 'in_progress').expect(200);
    await setStatus(agent, ticket, 'resolved').expect(200);

    const back = await setStatus(agent, ticket, 'open').expect(409);
    expect(back.body.error.code).toBe('INVALID_TRANSITION');

    const closed = (await setStatus(agent, ticket, 'closed').expect(200)).body;
    expect(closed.allowedStatuses).toEqual([]); // final
    expect(closed.history.map((h: { type: string; by: string }) => `${h.type}:${h.by}`)).toEqual([
      'created:Customer',
      'status_changed:Arjun Mehta',
      'status_changed:Arjun Mehta',
      'status_changed:Arjun Mehta',
    ]);
  });

  it("won't resolve while the customer waits in a paused chat: hand back instead", async () => {
    const ticket = await escalatedTicket('Needs hand-back');
    const detail = (await agent.get(`/api/support/tickets/${ticket}`).expect(200)).body;
    expect(detail.allowedStatuses).not.toContain('resolved');

    const res = await setStatus(agent, ticket, 'resolved').expect(409);
    expect(res.body.error.code).toBe('HANDBACK_REQUIRED');
  });

  it('refuses to overwrite a change another agent made a moment earlier', async () => {
    const ticket = await plainTicket('Race');
    // Simulate the exact race: between our READ of the ticket and our WRITE, another agent
    // changes it. (Two real parallel requests would only hit this window by luck.)
    const realUpdateOne = TicketModel.updateOne.bind(TicketModel);
    vi.spyOn(TicketModel, 'updateOne').mockImplementationOnce(((filter, update) =>
      realUpdateOne({ ticketNumber: ticket }, { status: 'waiting_on_customer' }).then(() =>
        realUpdateOne(filter, update),
      )) as typeof TicketModel.updateOne);

    const res = await setStatus(agent, ticket, 'in_progress').expect(409);
    expect(res.body.error.code).toBe('TICKET_CHANGED');
    const detail = (await agent.get(`/api/support/tickets/${ticket}`).expect(200)).body;
    expect(detail.ticket.status).toBe('waiting_on_customer'); // the other agent's change kept
    vi.restoreAllMocks();
  });
});

describe('agent replies', () => {
  it('appear in the customer chat with the agent’s first name', async () => {
    const ticket = await escalatedTicket('Reply test');
    const reply = await agent
      .post(`/api/support/tickets/${ticket}/replies`)
      .send({ message: 'Hi Priya, I am on it.' })
      .expect(201);
    expect(reply.body.message).toMatchObject({ role: 'agent', authorName: 'Arjun' });

    const detail = (await agent.get(`/api/support/tickets/${ticket}`).expect(200)).body;
    expect(detail.ticket).toMatchObject({
      status: 'in_progress',
      assignedTo: { name: 'Arjun Mehta' },
    });
  });

  it('are refused when no customer is waiting in the chat', async () => {
    const ticket = await plainTicket('No chat');
    const res = await agent
      .post(`/api/support/tickets/${ticket}/replies`)
      .send({ message: 'Hello?' })
      .expect(409);
    expect(res.body.error.code).toBe('CANNOT_REPLY');
  });
});
