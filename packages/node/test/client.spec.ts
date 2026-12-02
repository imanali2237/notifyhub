import { readFileSync } from 'node:fs';
import {
  AuthError,
  ConnectionError,
  NotFoundError,
  NotifyHub,
  NotifyHubError,
  RateLimitError,
  ServerError,
  TimeoutError,
  ValidationError,
  VERSION,
} from '../src/index.js';
import { retryDelay, setSleep } from '../src/http.js';

const BASE = 'https://notify.example.com';
const QUEUED = {
  status: 'queued',
  transactionId: 'tx-1',
  notifications: [{ channel: 'email', notificationId: 'n1' }],
};

type Reply =
  { status?: number; body?: unknown; headers?: Record<string, string> } | Error;

/** A fetch that answers with `replies` in order and records every call. */
function mockFetch(...replies: Reply[]) {
  const calls: { url: string; init: RequestInit; body: any }[] = [];
  const fn = vi.fn(async (url: string, init: RequestInit) => {
    calls.push({
      url,
      init,
      body: init.body ? JSON.parse(init.body as string) : undefined,
    });
    const reply = replies[Math.min(calls.length - 1, replies.length - 1)];
    if (reply instanceof Error) throw reply;
    const text =
      reply.body === undefined
        ? ''
        : typeof reply.body === 'string'
          ? reply.body
          : JSON.stringify(reply.body);
    return new Response(text, {
      status: reply.status ?? 200,
      headers: reply.headers,
    });
  });
  return { fetch: fn as unknown as typeof fetch, calls };
}

const client = (f: typeof fetch, extra: object = {}) =>
  new NotifyHub({
    apiKey: 'nh_test_abc',
    baseUrl: `${BASE}/`,
    fetch: f,
    ...extra,
  });

const delays: number[] = [];
beforeEach(() => {
  delays.length = 0;
  setSleep(async (ms) => void delays.push(ms));
});

describe('redirects', () => {
  it('are never followed, so the API key never leaves for another host', async () => {
    const { fetch, calls } = mockFetch({
      status: 301,
      headers: { location: 'https://elsewhere.example.net/v1/email/send' },
    });
    const err = await client(fetch)
      .apiKeys.current()
      .catch((e: unknown) => e);

    expect(calls[0].init.redirect).toBe('manual');
    expect(calls).toHaveLength(1); // not retried either
    expect(err).toBeInstanceOf(NotifyHubError);
    expect((err as NotifyHubError).status).toBe(301);
    expect((err as Error).message).toMatch(
      /redirect to https:\/\/elsewhere\.example\.net.*Set baseUrl/,
    );
  });
});

describe('constructor', () => {
  it('requires apiKey and an http(s) baseUrl', () => {
    const { fetch } = mockFetch({ body: {} });
    expect(() => new NotifyHub({ apiKey: '', baseUrl: BASE, fetch })).toThrow(
      /apiKey/,
    );
    expect(
      () =>
        new NotifyHub({ apiKey: 'k', baseUrl: 'notify.example.com', fetch }),
    ).toThrow(/baseUrl/);
  });

  it('refuses to run in a browser (the API key would leak)', () => {
    const g = globalThis as { window?: unknown };
    g.window = {};
    try {
      expect(() => new NotifyHub({ apiKey: 'k', baseUrl: BASE })).toThrow(
        /server/,
      );
    } finally {
      delete g.window;
    }
  });

  it('VERSION matches package.json', () => {
    const pkg = JSON.parse(
      readFileSync(new URL('../package.json', import.meta.url), 'utf8'),
    );
    expect(VERSION).toBe(pkg.version);
  });
});

describe('requests', () => {
  it('trigger → POST /v1/events/trigger with the key, JSON and a generated idempotency key', async () => {
    const { fetch, calls } = mockFetch({ status: 202, body: QUEUED });
    const result = await client(fetch).trigger({
      event: 'order-shipped',
      to: { subscriberId: 'u1', email: 'sara@example.com' },
      payload: { orderId: 'A42' },
      channels: {
        email: { subject: 'Hi', text: 'Hello' },
        in_app: { body: 'Hello' },
      },
    });

    expect(result).toEqual(QUEUED);
    const [{ url, init, body }] = calls;
    expect(url).toBe(`${BASE}/v1/events/trigger`);
    expect(init.method).toBe('POST');
    const headers = init.headers as Record<string, string>;
    expect(headers['x-api-key']).toBe('nh_test_abc');
    expect(headers['content-type']).toBe('application/json');
    expect(headers['user-agent']).toBe(`notifyhub-node/${VERSION}`);
    expect(body.idempotencyKey).toMatch(/^[0-9a-f-]{36}$/);
    expect(body.channels.in_app).toEqual({ body: 'Hello' });
  });

  it('keeps your own idempotency key', async () => {
    const { fetch, calls } = mockFetch({ status: 202, body: QUEUED });
    await client(fetch).email.send({
      to: { subscriberId: 'u1', email: 'a@b.co' },
      subject: 'Hi',
      text: 'x',
      idempotencyKey: 'order-A42',
    });
    expect(calls[0].body.idempotencyKey).toBe('order-A42');
  });

  it('email.send / inApp.send use their endpoints with top-level content', async () => {
    const { fetch, calls } = mockFetch({ status: 202, body: QUEUED });
    const nh = client(fetch);
    await nh.email.send({
      to: { subscriberId: 'u1', email: 'a@b.co' },
      subject: 'S',
      html: '<p>x</p>',
    });
    await nh.inApp.send({
      to: { subscriberId: 'u1' },
      title: 'T',
      body: 'B',
      actionUrl: '/x',
    });

    expect(calls[0].url).toBe(`${BASE}/v1/email/send`);
    expect(calls[0].body).toMatchObject({ subject: 'S', html: '<p>x</p>' });
    expect(calls[1].url).toBe(`${BASE}/v1/in-app/send`);
    expect(calls[1].body).toMatchObject({
      title: 'T',
      body: 'B',
      actionUrl: '/x',
    });
  });

  it('a duplicate (200) is returned as a result, not an error', async () => {
    const { fetch } = mockFetch({
      status: 200,
      body: { ...QUEUED, status: 'duplicate' },
    });
    const r = await client(fetch).inApp.send({
      to: { subscriberId: 'u1' },
      body: 'B',
    });
    expect(r.status).toBe('duplicate');
  });

  it('notifications.get → GET with the id encoded, no body', async () => {
    const { fetch, calls } = mockFetch({ body: { id: 'a/b', status: 'sent' } });
    const n = await client(fetch).notifications.get('a/b');
    expect(n.status).toBe('sent');
    expect(calls[0].url).toBe(`${BASE}/v1/notifications/a%2Fb`);
    expect(calls[0].init.method).toBe('GET');
    expect(calls[0].init.body).toBeUndefined();
  });

  it('inbox.createToken → POST /v1/inbox/tokens', async () => {
    const token = {
      token: 'eyJ',
      subscriberId: 'u1',
      expiresAt: '2026-12-01T00:00:00.000Z',
    };
    const { fetch, calls } = mockFetch({ status: 201, body: token });
    await expect(client(fetch).inbox.createToken('u1')).resolves.toEqual(token);
    expect(calls[0].url).toBe(`${BASE}/v1/inbox/tokens`);
    expect(calls[0].body).toEqual({ subscriberId: 'u1' });
  });

  it('apiKeys.current → GET /v1/api-keys/current', async () => {
    const { fetch, calls } = mockFetch({ body: { tenantName: 'Shop' } });
    await client(fetch).apiKeys.current();
    expect(calls[0].url).toBe(`${BASE}/v1/api-keys/current`);
  });
});

describe('errors', () => {
  const cases: [number, typeof NotifyHubError][] = [
    [400, ValidationError],
    [401, AuthError],
    [404, NotFoundError],
  ];

  it.each(cases)(
    '%i → typed error with status and server message, not retried',
    async (status, Cls) => {
      const { fetch } = mockFetch({
        status,
        body: { statusCode: status, message: 'nope', error: 'X' },
      });
      const err = await client(fetch)
        .notifications.get('n1')
        .catch((e: unknown) => e);
      expect(err).toBeInstanceOf(Cls);
      expect(err).toBeInstanceOf(NotifyHubError);
      expect(err).toMatchObject({ status, message: 'nope' });
      expect(fetch).toHaveBeenCalledTimes(1);
    },
  );

  it('validation messages come as a list', async () => {
    const { fetch } = mockFetch({
      status: 400,
      body: {
        statusCode: 400,
        message: ['to.email is required', 'subject should not be empty'],
      },
    });
    const err = (await client(fetch)
      .trigger({} as never)
      .catch((e: unknown) => e)) as ValidationError;
    expect(err.messages).toEqual([
      'to.email is required',
      'subject should not be empty',
    ]);
    expect(err.message).toBe(
      'to.email is required; subject should not be empty',
    );
  });

  it('a non-JSON error page still gives a useful error', async () => {
    const { fetch } = mockFetch({
      status: 502,
      body: '<html>Bad Gateway</html>',
    });
    const err = await client(fetch, { maxRetries: 0 })
      .notifications.get('n1')
      .catch((e: unknown) => e);
    expect(err).toBeInstanceOf(ServerError);
    expect((err as ServerError).body).toBe('<html>Bad Gateway</html>');
  });
});

describe('retries', () => {
  it('retries 5xx with backoff and the SAME idempotency key, then succeeds', async () => {
    const { fetch, calls } = mockFetch(
      { status: 503, body: { message: 'Queue unavailable' } },
      { status: 500, body: {} },
      { status: 202, body: QUEUED },
    );
    await expect(
      client(fetch).email.send({
        to: { subscriberId: 'u1', email: 'a@b.co' },
        subject: 'S',
        text: 't',
      }),
    ).resolves.toEqual(QUEUED);
    expect(calls).toHaveLength(3);
    expect(new Set(calls.map((c) => c.body.idempotencyKey)).size).toBe(1);
    expect(delays).toHaveLength(2);
  });

  it('gives up after maxRetries and throws the last error', async () => {
    const { fetch } = mockFetch({ status: 503, body: { message: 'down' } });
    const err = await client(fetch, { maxRetries: 1 })
      .notifications.get('n1')
      .catch((e: unknown) => e);
    expect(err).toBeInstanceOf(ServerError);
    expect(fetch).toHaveBeenCalledTimes(2);
  });

  it('per-call maxRetries overrides the client', async () => {
    const { fetch } = mockFetch({ status: 503, body: {} });
    await client(fetch)
      .notifications.get('n1', { maxRetries: 0 })
      .catch(() => {});
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it('429 waits for Retry-After, then retries', async () => {
    const { fetch } = mockFetch(
      {
        status: 429,
        body: { message: 'Too many requests' },
        headers: { 'retry-after': '3' },
      },
      { status: 202, body: QUEUED },
    );
    await client(fetch).inApp.send({ to: { subscriberId: 'u1' }, body: 'B' });
    expect(delays).toEqual([3000]);
  });

  it('429 with a long Retry-After is thrown right away as RateLimitError', async () => {
    const { fetch } = mockFetch({
      status: 429,
      body: { message: 'Too many requests' },
      headers: { 'retry-after': '600' },
    });
    const err = await client(fetch)
      .inApp.send({ to: { subscriberId: 'u1' }, body: 'B' })
      .catch((e: unknown) => e);
    expect(err).toBeInstanceOf(RateLimitError);
    expect((err as RateLimitError).retryAfter).toBe(600);
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it('network errors are retried, then thrown as ConnectionError', async () => {
    const { fetch } = mockFetch(new TypeError('fetch failed'));
    const err = await client(fetch)
      .notifications.get('n1')
      .catch((e: unknown) => e);
    expect(err).toBeInstanceOf(ConnectionError);
    expect((err as Error).message).toMatch(/Could not reach NotifyHub/);
    expect(fetch).toHaveBeenCalledTimes(3);
  });

  it('times out with TimeoutError', async () => {
    const hanging = vi.fn(
      (_url: string, init: RequestInit) =>
        new Promise<Response>((_, reject) =>
          init.signal!.addEventListener('abort', () =>
            reject(init.signal!.reason),
          ),
        ),
    ) as unknown as typeof fetch;
    const err = await client(hanging, { timeoutMs: 20, maxRetries: 1 })
      .notifications.get('n1')
      .catch((e: unknown) => e);
    expect(err).toBeInstanceOf(TimeoutError);
    expect(err).toBeInstanceOf(ConnectionError);
    expect(hanging).toHaveBeenCalledTimes(2);
  });

  it('a caller abort is not retried and keeps its reason', async () => {
    const controller = new AbortController();
    const reason = new Error('user cancelled');
    const f = vi.fn(async () => {
      controller.abort(reason);
      throw reason;
    }) as unknown as typeof fetch;
    const err = await client(f)
      .notifications.get('n1', { signal: controller.signal })
      .catch((e: unknown) => e);
    expect(err).toBe(reason);
    expect(f).toHaveBeenCalledTimes(1);
  });

  it('backoff grows exponentially with jitter and is capped', () => {
    for (let i = 0; i < 50; i++) {
      expect(retryDelay(0)).toBeGreaterThanOrEqual(250);
      expect(retryDelay(0)).toBeLessThanOrEqual(500);
      expect(retryDelay(2)).toBeGreaterThanOrEqual(1000);
      expect(retryDelay(2)).toBeLessThanOrEqual(2000);
      expect(retryDelay(10)).toBeLessThanOrEqual(8000);
    }
    expect(retryDelay(0, 5)).toBe(5000);
  });
});
