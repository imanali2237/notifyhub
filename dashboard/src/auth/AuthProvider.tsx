import {
  useCallback,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import { api, ApiError } from '../lib/api';
import type { Account, SessionResponse } from '../lib/types';
import {
  AuthContext,
  type AuthContextValue,
  type AuthState,
} from './AuthContext';

const SESSION_EXPIRED = 'Your session ended. Please log in again.';

/**
 * The logged-in account. The session itself is an httpOnly cookie set by the
 * server, so it survives reloads and no script on the page can read it.
 */
export function AuthProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<AuthState>({ status: 'loading' });
  const [expiresAt, setExpiresAt] = useState<number | null>(null);

  const endSession = useCallback((notice?: string) => {
    setExpiresAt(null);
    setState({ status: 'signedOut', notice });
  }, []);

  // Is there a session already (a cookie from an earlier visit)?
  useEffect(() => {
    const controller = new AbortController();
    api<Account>('/v1/auth/me', { signal: controller.signal })
      .then((account) => setState({ status: 'signedIn', account }))
      .catch((err: unknown) => {
        if (controller.signal.aborted) return;
        // 401 = simply not logged in; anything else is worth showing.
        const notice =
          err instanceof ApiError && err.status === 401
            ? undefined
            : err instanceof Error
              ? err.message
              : String(err);
        setState({ status: 'signedOut', notice });
      });
    return () => controller.abort();
  }, []);

  // Show the login page the moment the session expires.
  useEffect(() => {
    if (expiresAt === null) return;
    // setTimeout overflows above ~24.8 days; such long sessions skip the timer.
    const delay = Math.min(expiresAt - Date.now(), 2 ** 31 - 1);
    const timer = setTimeout(() => endSession(SESSION_EXPIRED), delay);
    return () => clearTimeout(timer);
  }, [expiresAt, endSession]);

  const login = useCallback(async (email: string, password: string) => {
    const res = await api<SessionResponse>('/v1/auth/session', {
      method: 'POST',
      body: { email, password },
    });
    setExpiresAt(new Date(res.expiresAt).getTime());
    setState({
      status: 'signedIn',
      account: { user: res.user, tenant: res.tenant },
    });
  }, []);

  const logout = useCallback(async () => {
    // Even if the server can't be reached, leave the dashboard.
    await api('/v1/auth/logout', { method: 'POST' }).catch(() => undefined);
    endSession();
  }, [endSession]);

  const request = useCallback<AuthContextValue['request']>(
    async (path, options) => {
      try {
        return await api(path, options);
      } catch (err) {
        if (err instanceof ApiError && err.status === 401) {
          endSession(SESSION_EXPIRED);
        }
        throw err;
      }
    },
    [endSession],
  );

  const value = useMemo(
    () => ({ state, login, logout, endSession, request }),
    [state, login, logout, endSession, request],
  );
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}
