import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react';
import { authApi } from '../../api/auth';
import { api } from '../../api/client';
import { isUnauthorizedError } from '../../api/errors';
import type { User } from '../../types/auth';
import { AuthContext, type AuthContextValue, type AuthStatus } from './authContext';

/**
 * Holds "who is logged in" for the whole app.
 *
 * Note: this is only for the UI (what to show). SECURITY is enforced by the server:
 * every API call checks the cookie, so hiding a button here protects nothing by itself.
 */
export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [status, setStatus] = useState<AuthStatus>('loading');

  const setSession = useCallback((next: User | null) => {
    setUser(next);
    setStatus(next ? 'authenticated' : 'anonymous');
  }, []);

  // On first load: is there still a valid session cookie?
  useEffect(() => {
    authApi.me().then(setSession, () => setSession(null));
  }, [setSession]);

  // If ANY request answers 401 (session expired, or "log out everywhere" on another
  // device), switch to logged out; the route guard then shows the login page.
  useEffect(() => {
    const id = api.interceptors.response.use(undefined, (error: unknown) => {
      if (isUnauthorizedError(error)) setSession(null);
      return Promise.reject(error);
    });
    return () => api.interceptors.response.eject(id);
  }, [setSession]);

  const value = useMemo<AuthContextValue>(
    () => ({
      status,
      user,
      login: async (input) => setSession(await authApi.login(input)),
      register: async (input) => setSession(await authApi.register(input)),
      logout: async () => {
        try {
          await authApi.logout();
        } finally {
          setSession(null); // even if the request fails, forget the user locally
        }
      },
    }),
    [status, user, setSession],
  );

  return <AuthContext value={value}>{children}</AuthContext>;
}
