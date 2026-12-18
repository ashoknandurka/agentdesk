import axios from 'axios';

/**
 * The single Axios instance the whole frontend uses.
 * - baseURL: '/api' in development (Vite proxies it to Express).
 *   For production set VITE_API_URL (e.g. https://api.example.com/api).
 * - withCredentials: send cookies (we will use an httpOnly auth cookie in Phase 10).
 */
export const api = axios.create({
  baseURL: import.meta.env.VITE_API_URL ?? '/api',
  withCredentials: true,
  timeout: 30_000,
});
