import { render } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { App } from '../src/App';
import { AuthProvider } from '../src/auth/AuthProvider';
import type { Account, AuthConfig } from '../src/lib/types';

export const ACCOUNT: Account = {
  user: { id: 'u1', email: 'ali@myshop.com', name: 'Ali', emailVerified: true },
  tenant: { id: 't1', name: 'MyShop' },
};

export const CONFIG: AuthConfig = {
  signupOpen: false,
  setupRequired: false,
  setupCodeRequired: false,
  emailVerificationRequired: false,
};

/** POST /v1/auth/session answer (the real token goes in an httpOnly cookie). */
export const SESSION = {
  ...ACCOUNT,
  expiresAt: new Date(Date.now() + 8 * 3600_000).toISOString(),
};

/** Not logged in: what GET /v1/auth/me answers without a session cookie. */
export const NO_SESSION = {
  status: 401,
  body: { message: 'Missing Authorization: Bearer <token> header' },
};

type Reply = { status?: number; body?: unknown };
type Handler = Reply | ((init: RequestInit) => Reply);

/**
 * Replaces fetch with fixed answers, keyed by "METHOD /path".
 * Unknown routes answer 404. Returns the mock to inspect the calls.
 * Without a session cookie, GET /v1/auth/me answers 401 unless mocked.
 */
export function mockApi(routes: Record<string, Handler>) {
  const fetchMock = vi.fn(
    async (input: RequestInfo | URL, init: RequestInit = {}) => {
      const key = `${init.method ?? 'GET'} ${String(input)}`;
      const handler =
        routes[key] ?? (key === 'GET /v1/auth/me' ? NO_SESSION : undefined);
      const reply: Reply = !handler
        ? { status: 404, body: { message: `No mock for ${key}` } }
        : typeof handler === 'function'
          ? handler(init)
          : handler;
      return new Response(JSON.stringify(reply.body ?? {}), {
        status: reply.status ?? 200,
        headers: { 'Content-Type': 'application/json' },
      });
    },
  );
  vi.stubGlobal('fetch', fetchMock);
  return fetchMock;
}

export function renderApp(path = '/') {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <AuthProvider>
        <App />
      </AuthProvider>
    </MemoryRouter>,
  );
}
