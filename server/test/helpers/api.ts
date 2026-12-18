import request from 'supertest';
import { createApp } from '../../src/app.js';
import { env } from '../../src/config/env.js';

/** Created once per test file: the same Express app the server runs (all middleware). */
export const app = createApp();

export const DEMO_EMAILS = {
  priya: 'priya.sharma@example.com',
  rahul: 'rahul.verma@example.com',
  agent: 'agent@agentdesk.example',
  admin: 'admin@agentdesk.example',
} as const;
export type DemoUser = keyof typeof DEMO_EMAILS;

/**
 * A logged-in "browser": supertest's agent keeps cookies between requests, exactly like
 * a browser keeps our httpOnly session cookie.
 */
export async function loginAs(user: DemoUser) {
  const agent = request.agent(app);
  await agent
    .post('/api/auth/login')
    .send({ email: DEMO_EMAILS[user], password: env.SEED_DEMO_PASSWORD })
    .expect(200);
  return agent;
}

/** Requests without any cookie (a logged-out visitor). */
export const anonymous = () => request(app);
