import type { Request } from 'express';

/**
 * TEMPORARY (until Phase 10 adds real login).
 *
 * Every service already takes a `userId` and checks ownership, so the security
 * pattern is in place from day one. Today everyone is the same demo customer; in
 * Phase 10 this function will return the id from the verified JWT (`req.user.id`).
 * The rule stays the same: the user id always comes from the server, never from the
 * request body or URL.
 */
export const DEMO_USER_ID = '000000000000000000000001';

export function getCurrentUserId(_req: Request): string {
  return DEMO_USER_ID;
}
