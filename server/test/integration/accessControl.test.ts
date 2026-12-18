import { describe, expect, it } from 'vitest';
import { anonymous, loginAs } from '../helpers/api.js';
import { newConversation } from '../helpers/chat.js';

/**
 * AUTHORIZATION is enforced by the backend, whatever the frontend shows.
 * 401 = not logged in, 403 = logged in but wrong role, 404 = not YOURS (we don't even
 * confirm that another customer's order or conversation exists).
 */
describe('who can call what', () => {
  it.each([
    ['get', '/api/conversations'],
    ['get', '/api/orders'],
    ['get', '/api/tickets'],
    ['get', '/api/support/tickets'],
    ['get', '/api/documents'],
    ['post', '/api/chat/000000000000000000000000'],
  ] as const)('%s %s needs a login (401)', async (method, url) => {
    const res = await anonymous()[method](url).send({ message: 'hi' });
    expect(res.status).toBe(401);
  });

  it('the health check stays public', async () => {
    await anonymous().get('/api/health').expect(200);
  });

  it('customers cannot open the support dashboard or the knowledge base (403)', async () => {
    const priya = await loginAs('priya');
    await priya.get('/api/support/tickets').expect(403);
    await priya.get('/api/documents').expect(403);
  });

  it('agents can use the dashboard but not manage documents', async () => {
    const agent = await loginAs('agent');
    await agent.get('/api/support/tickets').expect(200);
    await agent.get('/api/documents').expect(403);
  });

  it('admins can do both', async () => {
    const admin = await loginAs('admin');
    await admin.get('/api/support/tickets').expect(200);
    await admin.get('/api/documents').expect(200);
  });
});

describe('ownership: customers only see their own data', () => {
  it('lists only your own orders', async () => {
    const rahul = await loginAs('rahul');
    const res = await rahul.get('/api/orders').expect(200);
    expect(res.body.orders.map((o: { orderNumber: string }) => o.orderNumber)).toEqual(['ORD2001']);
  });

  it("answers 404 for another customer's order", async () => {
    const rahul = await loginAs('rahul');
    await rahul.get('/api/orders/ORD1001').expect(404);
    await rahul.get('/api/orders/ORD1001/cancellation').expect(404);
  });

  it("answers 404 for another customer's conversation (read, chat, delete)", async () => {
    const priya = await loginAs('priya');
    const rahul = await loginAs('rahul');
    const id = await newConversation(priya);

    await rahul.get(`/api/conversations/${id}`).expect(404);
    await rahul.post(`/api/chat/${id}`).send({ message: 'hello' }).expect(404);
    await rahul.delete(`/api/conversations/${id}`).expect(404);
    await priya.get(`/api/conversations/${id}`).expect(200); // still there
  });

  it('rejects malformed ids before touching the database (400)', async () => {
    const priya = await loginAs('priya');
    await priya.get('/api/conversations/not-an-id').expect(400);
    await priya.get('/api/orders/DROP-TABLE').expect(400);
  });
});
