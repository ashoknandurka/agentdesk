import { SignJWT } from 'jose';
import { describe, expect, it } from 'vitest';
import { signToken, verifyToken } from '../../src/modules/auth/token.js';

const claims = { userId: '000000000000000000000001', role: 'customer' as const, tokenVersion: 3 };
const secret = new TextEncoder().encode(process.env.JWT_SECRET);

/** Builds a token by hand, to test what verifyToken does with unusual ones. */
const craft = (
  payload: Record<string, unknown>,
  opts: { exp?: string | number; aud?: string } = {},
) =>
  new SignJWT(payload)
    .setProtectedHeader({ alg: 'HS256' })
    .setSubject(claims.userId)
    .setIssuer('agentdesk-api')
    .setAudience(opts.aud ?? 'agentdesk-web')
    .setExpirationTime(opts.exp ?? '1h')
    .sign(secret);

describe('session tokens (JWT)', () => {
  it('round-trips the claims', async () => {
    expect(await verifyToken(await signToken(claims))).toEqual(claims);
  });

  it('rejects a token whose payload was edited (e.g. role → admin)', async () => {
    const [header, , signature] = (await signToken(claims)).split('.');
    const forged = Buffer.from(
      JSON.stringify({ sub: claims.userId, role: 'admin', ver: 3 }),
    ).toString('base64url');
    expect(await verifyToken(`${header}.${forged}.${signature}`)).toBeNull();
  });

  it('rejects an expired token', async () => {
    const expired = await craft(
      { role: 'customer', ver: 0 },
      { exp: Math.floor(Date.now() / 1000) - 60 },
    );
    expect(await verifyToken(expired)).toBeNull();
  });

  it('rejects a token made for another audience', async () => {
    expect(
      await verifyToken(await craft({ role: 'customer', ver: 0 }, { aud: 'other-app' })),
    ).toBeNull();
  });

  it('rejects an unknown role and a missing version', async () => {
    expect(await verifyToken(await craft({ role: 'superuser', ver: 0 }))).toBeNull();
    expect(await verifyToken(await craft({ role: 'customer' }))).toBeNull();
  });

  it('rejects "alg: none" tokens and garbage', async () => {
    const header = Buffer.from(JSON.stringify({ alg: 'none' })).toString('base64url');
    const body = Buffer.from(
      JSON.stringify({ sub: claims.userId, role: 'admin', ver: 0 }),
    ).toString('base64url');
    expect(await verifyToken(`${header}.${body}.`)).toBeNull();
    expect(await verifyToken('not.a.token')).toBeNull();
  });
});
