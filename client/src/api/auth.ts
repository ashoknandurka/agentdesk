import type { LoginInput, RegisterInput, User } from '../types/auth';
import { api } from './client';

/**
 * The session lives in an httpOnly cookie that the SERVER sets and JavaScript cannot
 * read. So the frontend never handles a token: it just asks "who am I?" (/auth/me),
 * and the browser attaches the cookie to every request by itself.
 */
export const authApi = {
  async me(): Promise<User> {
    const { data } = await api.get<{ user: User }>('/auth/me');
    return data.user;
  },
  async login(input: LoginInput): Promise<User> {
    const { data } = await api.post<{ user: User }>('/auth/login', input);
    return data.user;
  },
  async register(input: RegisterInput): Promise<User> {
    const { data } = await api.post<{ user: User }>('/auth/register', input);
    return data.user;
  },
  async logout(): Promise<void> {
    await api.post('/auth/logout');
  },
};
