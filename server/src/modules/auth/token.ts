import { jwtVerify, SignJWT } from 'jose';
import { env } from '../../config/env.js';
import { USER_ROLES, type UserRole } from '../users/user.model.js';

/**
 * LOGIN TOKENS (JWT, signed with HS256 and JWT_SECRET).
 *
 * A JWT is a small signed JSON document: anyone can READ it, but nobody can CHANGE it
 * without the secret (the signature would no longer match). It says "user X logged in,
 * valid until Y". The browser keeps it in an httpOnly cookie (see auth.cookies.ts).
 *
 * `ver` is the user's tokenVersion. Bumping it in the database ("log out everywhere",
 * password change) makes every older token invalid, which a JWT alone can't do.
 */
const secret = new TextEncoder().encode(env.JWT_SECRET);
const ISSUER = 'agentdesk-api';
const AUDIENCE = 'agentdesk-web';

export interface TokenClaims {
  userId: string;
  role: UserRole;
  tokenVersion: number;
}

export function signToken(claims: TokenClaims): Promise<string> {
  return new SignJWT({ role: claims.role, ver: claims.tokenVersion })
    .setProtectedHeader({ alg: 'HS256' })
    .setSubject(claims.userId)
    .setIssuer(ISSUER)
    .setAudience(AUDIENCE)
    .setIssuedAt()
    .setExpirationTime(`${env.AUTH_SESSION_DAYS}d`)
    .sign(secret);
}

/** Returns the claims, or null if the token is missing, forged, expired or malformed. */
export async function verifyToken(token: string): Promise<TokenClaims | null> {
  try {
    const { payload } = await jwtVerify(token, secret, {
      issuer: ISSUER,
      audience: AUDIENCE,
      algorithms: ['HS256'], // only the algorithm we sign with ("alg: none" is rejected)
    });
    const role = USER_ROLES.find((r) => r === payload.role);
    if (typeof payload.sub !== 'string' || typeof payload.ver !== 'number' || !role) return null;
    return { userId: payload.sub, role, tokenVersion: payload.ver };
  } catch {
    return null;
  }
}
