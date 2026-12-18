import { createContext, useContext } from 'react';
import type { LoginInput, RegisterInput, User } from '../../types/auth';

/**
 * - loading:       we don't know yet (asking the server on first load)
 * - authenticated: `user` is set
 * - anonymous:     logged out
 */
export type AuthStatus = 'loading' | 'authenticated' | 'anonymous';

export interface AuthContextValue {
  status: AuthStatus;
  user: User | null;
  login: (input: LoginInput) => Promise<void>;
  register: (input: RegisterInput) => Promise<void>;
  logout: () => Promise<void>;
}

export const AuthContext = createContext<AuthContextValue | null>(null);

export function useAuth(): AuthContextValue {
  const value = useContext(AuthContext);
  if (!value) throw new Error('useAuth must be used inside <AuthProvider>');
  return value;
}
