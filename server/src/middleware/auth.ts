import type { RequestHandler } from 'express';
import { AUTH_COOKIE, clearAuthCookie } from '../modules/auth/auth.cookies.js';
import { verifyToken } from '../modules/auth/token.js';
import {
  toPublicUser,
  UserModel,
  type PublicUser,
  type UserRole,
} from '../modules/users/user.model.js';
import { AppError } from '../utils/AppError.js';

// Teach TypeScript that our requests can carry the logged-in user.
declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Express {
    interface Request {
      user?: PublicUser;
    }
  }
}

/**
 * AUTHENTICATION ("who are you?"), on every request.
 *
 * Reads the session cookie, verifies the token's signature and expiry, then loads the
 * user from the database. Loading the user on each request costs one indexed lookup,
 * but it means a deleted user, a changed role, or "log out everywhere" takes effect
 * immediately instead of when the token expires.
 *
 * It never rejects a request by itself: it only sets req.user (or not). Routes decide
 * with requireAuth / requireRole.
 */
export const authenticate: RequestHandler = async (req, res, next) => {
  const token: unknown = req.cookies?.[AUTH_COOKIE];
  if (typeof token !== 'string' || !token) return next();

  const claims = await verifyToken(token);
  const user = claims
    ? await UserModel.findById(claims.userId).select('name email role tokenVersion').lean()
    : null;

  if (!claims || !user || user.tokenVersion !== claims.tokenVersion) {
    clearAuthCookie(res); // invalid or revoked: forget it
    return next();
  }
  req.user = toPublicUser(user);
  next();
};

/** 401 unless logged in. */
export const requireAuth: RequestHandler = (req, _res, next) => {
  if (!req.user) return next(new AppError(401, 'UNAUTHENTICATED', 'Please log in to continue'));
  next();
};

/**
 * AUTHORIZATION ("are you allowed?"): 403 unless the user has one of the roles.
 * Always enforced here on the server; hiding a button in the UI is only a convenience.
 */
export const requireRole =
  (...roles: UserRole[]): RequestHandler =>
  (req, _res, next) => {
    if (!req.user) return next(new AppError(401, 'UNAUTHENTICATED', 'Please log in to continue'));
    if (!roles.includes(req.user.role)) {
      return next(new AppError(403, 'FORBIDDEN', 'You do not have permission to do this'));
    }
    next();
  };
