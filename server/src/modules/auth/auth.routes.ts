import { Router, type RequestHandler } from 'express';
import { authRateLimit } from '../../middleware/rateLimit.js';
import { requireAuth } from '../../middleware/auth.js';
import { currentUser } from '../../utils/currentUser.js';
import { clearAuthCookie, setAuthCookie } from './auth.cookies.js';
import { loginSchema, registerSchema } from './auth.schemas.js';
import { authService } from './auth.service.js';

// POST /api/auth/register   { name, email, password } → 201 { user } + session cookie
const register: RequestHandler = async (req, res) => {
  const { user, token } = await authService.register(registerSchema.parse(req.body));
  setAuthCookie(res, token);
  res.status(201).json({ user });
};

// POST /api/auth/login   { email, password } → { user } + session cookie
const login: RequestHandler = async (req, res) => {
  const { user, token } = await authService.login(loginSchema.parse(req.body));
  setAuthCookie(res, token);
  res.json({ user });
};

// POST /api/auth/logout → 204, removes the cookie from this browser
const logout: RequestHandler = (_req, res) => {
  clearAuthCookie(res);
  res.status(204).end();
};

// POST /api/auth/logout-all → 204, invalidates the user's tokens on every device
const logoutAll: RequestHandler = async (req, res) => {
  await authService.logoutEverywhere(currentUser(req).id);
  clearAuthCookie(res);
  res.status(204).end();
};

// GET /api/auth/me → { user } (401 when not logged in). The app calls it on start.
const me: RequestHandler = (req, res) => {
  res.json({ user: currentUser(req) });
};

export const authRouter = Router();
authRouter.post('/register', authRateLimit, register);
authRouter.post('/login', authRateLimit, login);
authRouter.post('/logout', logout);
authRouter.post('/logout-all', requireAuth, logoutAll);
authRouter.get('/me', requireAuth, me);
