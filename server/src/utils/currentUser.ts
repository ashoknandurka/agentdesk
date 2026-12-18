import type { Request } from 'express';
import type { PublicUser } from '../modules/users/user.model.js';
import { AppError } from './AppError.js';

/**
 * The logged-in user, set by the `authenticate` middleware from the verified session
 * cookie. The user id ALWAYS comes from here, never from the request body or URL:
 * that is what stops one customer from reading another's data by changing an id.
 *
 * Use it in routes behind `requireAuth`; elsewhere it throws 401.
 */
export function currentUser(req: Request): PublicUser {
  if (!req.user) throw new AppError(401, 'UNAUTHENTICATED', 'Please log in to continue');
  return req.user;
}

export const getCurrentUserId = (req: Request): string => currentUser(req).id;
