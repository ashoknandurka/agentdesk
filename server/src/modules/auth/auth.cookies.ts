import type { CookieOptions, Response } from 'express';
import { env } from '../../config/env.js';

/**
 * The token lives in a cookie the browser sends automatically, with these protections:
 *  - httpOnly: JavaScript can't read it, so an XSS bug can't steal it
 *    (unlike localStorage);
 *  - secure (production): only sent over HTTPS;
 *  - sameSite 'lax': not sent with cross-site POST/DELETE requests, which blocks
 *    classic CSRF (another site making your browser call our API as you).
 */
export const AUTH_COOKIE = 'agentdesk_session';

const options: CookieOptions = {
  httpOnly: true,
  secure: env.NODE_ENV === 'production',
  sameSite: 'lax',
  path: '/',
};

export function setAuthCookie(res: Response, token: string): void {
  res.cookie(AUTH_COOKIE, token, {
    ...options,
    maxAge: env.AUTH_SESSION_DAYS * 24 * 60 * 60 * 1000,
  });
}

export function clearAuthCookie(res: Response): void {
  res.clearCookie(AUTH_COOKIE, options);
}
