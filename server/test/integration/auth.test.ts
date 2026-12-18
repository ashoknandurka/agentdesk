import { describe, expect, it } from 'vitest';
import { UserModel } from '../../src/modules/users/user.model.js';
import type request from 'supertest';
import { anonymous, DEMO_EMAILS, loginAs } from '../helpers/api.js';

const sessionCookie = (res: request.Response) =>
  ([] as string[])
    .concat(res.headers['set-cookie'] ?? [])
    .find((c) => c.startsWith('agentdesk_session='));

describe('registration', () => {
  it('creates a customer, sets a secure session cookie, and never returns the hash', async () => {
    const res = await anonymous()
      .post('/api/auth/register')
      .send({ name: 'Meera Iyer', email: 'Meera@Example.com', password: 'a long enough phrase' })
      .expect(201);

    expect(res.body.user).toMatchObject({
      name: 'Meera Iyer',
      email: 'meera@example.com',
      role: 'customer',
    });
    expect(JSON.stringify(res.body)).not.toMatch(/hash|argon/i);
    expect(sessionCookie(res)).toMatch(/HttpOnly/);
    expect(sessionCookie(res)).toMatch(/SameSite=Lax/);

    const stored = await UserModel.findOne({ email: 'meera@example.com' })
      .select('+passwordHash')
      .lean();
    expect(stored?.passwordHash).toMatch(/^\$argon2id\$/);
  });

  it('ignores a requested role: public sign-up is always a customer', async () => {
    const res = await anonymous()
      .post('/api/auth/register')
      .send({
        name: 'Eve',
        email: 'eve@example.com',
        password: 'a long enough phrase',
        role: 'admin',
      })
      .expect(201);
    expect(res.body.user.role).toBe('customer');
  });

  it('rejects a duplicate email (409) and a weak password (400)', async () => {
    await anonymous()
      .post('/api/auth/register')
      .send({ name: 'X', email: DEMO_EMAILS.priya, password: 'a long enough phrase' })
      .expect(409);
    const weak = await anonymous()
      .post('/api/auth/register')
      .send({ name: 'X', email: 'x@example.com', password: 'short' })
      .expect(400);
    expect(weak.body.error.code).toBe('VALIDATION_ERROR');
  });
});

describe('login and sessions', () => {
  it('logs in, then /me returns the user', async () => {
    const priya = await loginAs('priya');
    const me = await priya.get('/api/auth/me').expect(200);
    expect(me.body.user).toMatchObject({ email: DEMO_EMAILS.priya, role: 'customer' });
  });

  it('gives the same answer for a wrong password and an unknown email', async () => {
    const wrong = await anonymous()
      .post('/api/auth/login')
      .send({ email: DEMO_EMAILS.priya, password: 'wrong password!' })
      .expect(401);
    const unknown = await anonymous()
      .post('/api/auth/login')
      .send({ email: 'nobody@example.com', password: 'wrong password!' })
      .expect(401);
    expect(wrong.body).toEqual(unknown.body);
  });

  it('logout clears the cookie; logout-all invalidates tokens on every device', async () => {
    const laptop = await loginAs('rahul');
    const phone = await loginAs('rahul');

    await laptop.post('/api/auth/logout').expect(204);
    await laptop.get('/api/auth/me').expect(401);
    await phone.get('/api/auth/me').expect(200); // other device unaffected

    const tablet = await loginAs('rahul');
    await tablet.post('/api/auth/logout-all').expect(204);
    await phone.get('/api/auth/me').expect(401); // old token no longer valid
  });

  it('treats a forged cookie as logged out', async () => {
    await anonymous()
      .get('/api/auth/me')
      .set('Cookie', 'agentdesk_session=eyJhbGciOiJIUzI1NiJ9.eyJyb2xlIjoiYWRtaW4ifQ.forged')
      .expect(401);
  });

  // Keep this test LAST in the file: afterwards this IP is locked out of logging in.
  // (Each test file loads its own copy of the app, so other files are not affected.)
  it('blocks password guessing: at most 10 failed attempts per 15 minutes (429)', async () => {
    const badLogin = () =>
      anonymous()
        .post('/api/auth/login')
        .send({ email: DEMO_EMAILS.agent, password: 'guess-guess' });
    const statuses: number[] = [];
    while (statuses.at(-1) !== 429 && statuses.length < 15)
      statuses.push((await badLogin()).status);

    expect(statuses.at(-1)).toBe(429);
    // Failed attempts earlier in this file (wrong password, 400s, 409) count too.
    expect(statuses.filter((s) => s === 401).length).toBeLessThanOrEqual(10);
    // Now even the right password is refused for a while.
    await anonymous()
      .post('/api/auth/login')
      .send({ email: DEMO_EMAILS.agent, password: process.env.SEED_DEMO_PASSWORD })
      .expect(429);
  });
});
