import type {
  InboxMessage,
  InboxSocket,
  SocketFactory,
} from '../src/core/types.js';

/** A controllable stand-in for a Socket.IO client socket. */
export class FakeSocket implements InboxSocket {
  connected = false;
  active = true;
  connectCalls = 0;
  lastToken: string | undefined;
  private handlers = new Map<string, ((...args: any[]) => void)[]>();

  constructor(
    readonly url: string,
    private readonly auth: (cb: (d: { token: string }) => void) => void,
  ) {}

  connect() {
    this.connectCalls++;
    this.auth((d) => {
      this.lastToken = d.token;
    });
  }
  disconnect() {
    this.connected = false;
  }
  on(event: string, fn: (...args: any[]) => void) {
    this.handlers.set(event, [...(this.handlers.get(event) ?? []), fn]);
  }
  off() {
    this.handlers.clear();
  }
  /** Simulates the server sending an event. */
  emit(event: string, ...args: unknown[]) {
    if (event === 'connect') this.connected = true;
    for (const fn of this.handlers.get(event) ?? []) fn(...args);
  }
}

export function fakeSocketFactory() {
  const sockets: FakeSocket[] = [];
  const factory: SocketFactory = (url, options) => {
    const s = new FakeSocket(url, options.auth);
    sockets.push(s);
    return s;
  };
  return { factory, sockets };
}

export function message(
  id: string,
  extra: Partial<InboxMessage> = {},
): InboxMessage {
  return {
    id,
    title: `Title ${id}`,
    body: `Body ${id}`,
    actionUrl: null,
    read: false,
    readAt: null,
    createdAt: new Date(
      Date.now() - Number(id.replace(/\D/g, '') || 0) * 60_000,
    ).toISOString(),
    ...extra,
  };
}

type Handler = (
  url: URL,
  init: RequestInit,
) => { status?: number; body?: unknown };

/** A fetch that routes "METHOD /path" to handlers and records every call. */
export function fakeServer(routes: Record<string, Handler>) {
  const calls: {
    method: string;
    path: string;
    url: URL;
    auth: string | undefined;
  }[] = [];
  const fetch = vi.fn(async (input: string, init: RequestInit = {}) => {
    const url = new URL(input);
    const method = init.method ?? 'GET';
    const auth = (init.headers as Record<string, string> | undefined)
      ?.authorization;
    calls.push({ method, path: url.pathname, url, auth });
    const key = `${method} ${url.pathname.replace(/\/messages\/[^/]+\/read$/, '/messages/:id/read')}`;
    const handler = routes[key];
    const res = handler
      ? handler(url, init)
      : { status: 404, body: { message: 'no route' } };
    return new Response(
      res.body === undefined ? '' : JSON.stringify(res.body),
      {
        status: res.status ?? 200,
        headers: { 'content-type': 'application/json' },
      },
    );
  });
  return { fetch: fetch as unknown as typeof globalThis.fetch, calls };
}

/** Lets pending promises (fetch → state update) settle. */
export const flush = () => new Promise((r) => setTimeout(r, 0));

/** A JWT-shaped string with an `exp` claim (not signed: the client never verifies). */
export function fakeJwt(expSecondsFromNow: number, sub = 'u1'): string {
  const b64 = (o: object) =>
    btoa(JSON.stringify(o))
      .replace(/=+$/, '')
      .replace(/\+/g, '-')
      .replace(/\//g, '_');
  return `${b64({ alg: 'HS256' })}.${b64({ sub, exp: Math.floor(Date.now() / 1000) + expSecondsFromNow })}.sig`;
}
