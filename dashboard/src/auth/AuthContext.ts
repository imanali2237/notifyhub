import { createContext, useContext } from 'react';
import type { Account } from '../lib/types';

export type AuthState =
  | { status: 'loading' }
  | { status: 'signedOut'; notice?: string }
  | { status: 'signedIn'; account: Account };

export interface AuthContextValue {
  state: AuthState;
  login(email: string, password: string): Promise<void>;
  /** Ends the session on the server too. */
  logout(): Promise<void>;
  /**
   * Forgets the session without calling the server (it already ended).
   * `notice` is shown on the login page, e.g. "Your session expired".
   */
  endSession(notice?: string): void;
  /** Calls the API as the logged-in user; a 401 logs out. */
  request<T>(
    path: string,
    options?: { method?: 'GET' | 'POST' | 'DELETE'; body?: unknown },
  ): Promise<T>;
}

export const AuthContext = createContext<AuthContextValue | null>(null);

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside <AuthProvider>');
  return ctx;
}

/** For pages behind <RequireAuth>, where the user is always signed in. */
export function useAccount(): Account {
  const { state } = useAuth();
  if (state.status !== 'signedIn') {
    throw new Error('useAccount must be used inside <RequireAuth>');
  }
  return state.account;
}
