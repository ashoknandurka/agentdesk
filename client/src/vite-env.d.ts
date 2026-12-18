/// <reference types="vite/client" />

/**
 * Client environment variables. Only variables starting with VITE_ reach the browser,
 * and they are PUBLIC: never put a real secret here.
 */
interface ImportMetaEnv {
  /** API base URL in production (development uses the Vite proxy at /api). */
  readonly VITE_API_URL?: string;
  /** Show the "Demo accounts" box outside development (public demo deployments). */
  readonly VITE_SHOW_DEMO_ACCOUNTS?: string;
  /** Shared password of the seeded demo accounts, for one-click demo login. */
  readonly VITE_DEMO_PASSWORD?: string;
}
