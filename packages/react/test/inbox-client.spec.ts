import { InboxClient } from '../src/core/inbox-client.js';
import { isSafeActionUrl } from '../src/core/url.js';
import { fakeServer, fakeSocketFactory, flush, message } from './helpers.js';

const BASE = 'https://notify.example.com';

function setup(
  routes: Parameters<typeof fakeServer>[0] = {},
  tokens = ['tok1', 'tok2', 'tok3'],
) {
  const server = fakeServer({
    'GET /v1/inbox/messages': () => ({
      body: {
        messages: [message('m1'), message('m2', { read: true })],
        unreadCount: 1,
        nextCursor: 'm2',
      },
    }),
    'POST /v1/inbox/messages/:id/read': () => ({
      body: message('m1', { read: true }),
    }),
    'POST /v1/inbox/read-all': () => ({ body: { updated: 1, unreadCount: 0 } }),
    ...routes,
  });
  const { factory, sockets } = fakeSocketFactory();
  let i = 0;
  const getToken = vi.fn(async () => tokens[Math.min(i++, tokens.length - 1)]);
  const client = new InboxClient({
    baseUrl: `${BASE}/`,
    getToken,
    fetch: server.fetch,
    socketFactory: factory,
  });
  return { client, server, sockets, getToken };
}

afterEach(() => vi.useRealTimers());

describe('InboxClient', () => {
  it('start: loads the first page with the token and connects to /inbox', async () => {
    const { client, server, sockets } = setup();
    expect(client.getState().status).toBe('idle');
    client.start();
    expect(client.getState().status).toBe('loading');
    await flush();

    const state = client.getState();
    expect(state.status).toBe('ready');
    expect(state.messages.map((m) => m.id)).toEqual(['m1', 'm2']);
    expect(state.unreadCount).toBe(1);
    expect(state.hasMore).toBe(true);
    expect(server.calls[0].url.search).toBe('?limit=20');
    expect(server.calls[0].auth).toBe('Bearer tok1');
    expect(sockets[0].url).toBe(`${BASE}/inbox`);
    expect(sockets[0].lastToken).toBe('tok1');
    client.stop();
  });

  it('a live notification is added on top with the new unread count (once)', async () => {
    const { client, sockets } = setup();
    client.start();
    await flush();
    const listener = vi.fn();
    client.subscribe(listener);

    const live = { message: message('m0'), unreadCount: 2 };
    sockets[0].emit('notification', live);
    sockets[0].emit('notification', live); // same message twice (e.g. two tabs' events)

    expect(client.getState().messages.map((m) => m.id)).toEqual([
      'm0',
      'm1',
      'm2',
    ]);
    expect(client.getState().unreadCount).toBe(2);
    expect(listener).toHaveBeenCalledTimes(1);
    client.stop();
  });

  it('unread_count from another tab updates the badge; 0 clears the unread dots', async () => {
    const { client, sockets } = setup();
    client.start();
    await flush();
    sockets[0].emit('unread_count', { unreadCount: 5 });
    expect(client.getState().unreadCount).toBe(5);
    sockets[0].emit('unread_count', { unreadCount: 0 });
    expect(client.getState().messages.every((m) => m.read)).toBe(true);
    client.stop();
  });

  it('markRead: shown read at once, then POSTed', async () => {
    const { client, server } = setup();
    client.start();
    await flush();
    const done = client.markRead('m1');
    expect(client.getState().messages[0].read).toBe(true);
    expect(client.getState().unreadCount).toBe(0);
    await done;
    expect(server.calls.at(-1)).toMatchObject({
      method: 'POST',
      path: '/v1/inbox/messages/m1/read',
    });
    client.stop();
  });

  it('markRead failure is undone and reported', async () => {
    const { client } = setup({
      'POST /v1/inbox/messages/:id/read': () => ({
        status: 404,
        body: { message: 'Message not found' },
      }),
    });
    client.start();
    await flush();
    await client.markRead('m1');
    expect(client.getState().messages[0].read).toBe(false);
    expect(client.getState().unreadCount).toBe(1);
    expect(client.getState().error?.message).toBe('Message not found');
    client.stop();
  });

  it('markRead on an already-read message does nothing', async () => {
    const { client, server } = setup();
    client.start();
    await flush();
    const before = server.calls.length;
    await client.markRead('m2');
    expect(server.calls.length).toBe(before);
    client.stop();
  });

  it('markAllRead', async () => {
    const { client, server } = setup();
    client.start();
    await flush();
    await client.markAllRead();
    expect(client.getState().messages.every((m) => m.read)).toBe(true);
    expect(client.getState().unreadCount).toBe(0);
    expect(server.calls.at(-1)).toMatchObject({
      method: 'POST',
      path: '/v1/inbox/read-all',
    });
    client.stop();
  });

  it('loadMore: next page with the cursor, appended', async () => {
    const { client, server } = setup({
      'GET /v1/inbox/messages': (url) =>
        url.searchParams.get('before') === 'm2'
          ? {
              body: {
                messages: [message('m3')],
                unreadCount: 1,
                nextCursor: null,
              },
            }
          : {
              body: {
                messages: [message('m1'), message('m2')],
                unreadCount: 1,
                nextCursor: 'm2',
              },
            },
    });
    client.start();
    await flush();
    await client.loadMore();
    expect(server.calls.at(-1)?.url.searchParams.get('before')).toBe('m2');
    expect(client.getState().messages.map((m) => m.id)).toEqual([
      'm1',
      'm2',
      'm3',
    ]);
    expect(client.getState().hasMore).toBe(false);
    await client.loadMore(); // no more pages: no request
    expect(
      server.calls.filter((c) => c.path === '/v1/inbox/messages'),
    ).toHaveLength(2);
    client.stop();
  });

  it('401: gets a new token and retries once', async () => {
    let n = 0;
    const { client, server, getToken } = setup({
      'GET /v1/inbox/messages': () =>
        ++n === 1
          ? {
              status: 401,
              body: { message: 'Invalid or expired subscriber token' },
            }
          : { body: { messages: [], unreadCount: 0, nextCursor: null } },
    });
    client.start();
    await flush();
    await flush();
    expect(client.getState().status).toBe('ready');
    expect(server.calls.map((c) => c.auth)).toEqual([
      'Bearer tok1',
      'Bearer tok2',
    ]);
    expect(getToken).toHaveBeenCalledTimes(2);
    client.stop();
  });

  it('a load error is shown as status error', async () => {
    const { client } = setup({
      'GET /v1/inbox/messages': () => ({ status: 500, body: {} }),
    });
    client.start();
    await flush();
    expect(client.getState().status).toBe('error');
    expect(client.getState().error?.message).toMatch(/500/);
    client.stop();
  });

  it('refused socket (bad/expired token): new token, reconnect with backoff', async () => {
    vi.useFakeTimers();
    const { client, sockets } = setup();
    client.start();
    await vi.advanceTimersByTimeAsync(0);
    const s = sockets[0];
    expect(s.connectCalls).toBe(1);

    s.active = false; // what socket.io sets when the server middleware refuses
    s.emit('connect_error', new Error('Invalid or expired subscriber token'));
    await vi.advanceTimersByTimeAsync(999);
    expect(s.connectCalls).toBe(1);
    await vi.advanceTimersByTimeAsync(1);
    expect(s.connectCalls).toBe(2);
    expect(s.lastToken).toBe('tok2'); // a fresh token, not the refused one
    client.stop();
  });

  it('network errors are left to Socket.IO (it retries on its own)', async () => {
    vi.useFakeTimers();
    const { client, sockets } = setup();
    client.start();
    await vi.advanceTimersByTimeAsync(0);
    sockets[0].emit('connect_error', new Error('xhr poll error')); // active stays true
    await vi.advanceTimersByTimeAsync(60_000);
    expect(sockets[0].connectCalls).toBe(1);
    client.stop();
  });

  it('server closed the socket (token expired): reconnects with a new token', async () => {
    vi.useFakeTimers();
    const { client, sockets } = setup();
    client.start();
    await vi.advanceTimersByTimeAsync(0);
    sockets[0].emit('connect');
    expect(client.getState().connected).toBe(true);
    sockets[0].emit('disconnect', 'io server disconnect');
    expect(client.getState().connected).toBe(false);
    await vi.advanceTimersByTimeAsync(1000);
    expect(sockets[0].connectCalls).toBe(2);
    expect(sockets[0].lastToken).toBe('tok2');
    client.stop();
  });

  it('after a reconnect, the newest page is loaded again to catch up', async () => {
    const { client, server, sockets } = setup();
    client.start();
    await flush();
    sockets[0].emit('connect');
    const loads = () =>
      server.calls.filter((c) => c.path === '/v1/inbox/messages').length;
    expect(loads()).toBe(1); // first connect: the initial load already ran
    sockets[0].emit('disconnect', 'transport close');
    sockets[0].emit('connect');
    await flush();
    expect(loads()).toBe(2);
    client.stop();
  });

  it('stop: disconnects and ignores late results', async () => {
    const { client, sockets } = setup();
    client.start();
    client.stop();
    await flush();
    expect(client.getState().status).toBe('loading');
    expect(sockets[0].connected).toBe(false);
  });

  it('requires an http(s) baseUrl', () => {
    expect(
      () =>
        new InboxClient({ baseUrl: 'notify.example.com', getToken: () => 't' }),
    ).toThrow(/baseUrl/);
  });
});

describe('isSafeActionUrl', () => {
  it.each([
    '/orders/A42',
    'https://shop.example.com/x',
    'http://localhost:5173/',
  ])('allows %s', (u) => {
    expect(isSafeActionUrl(u)).toBe(true);
  });
  it.each([
    'javascript:alert(1)',
    '//evil.com',
    'data:text/html,x',
    'orders',
    '',
    null,
    // Look like paths, but browsers open them as another site:
    '/\\evil.com',
    '/\t/evil.com',
    '/\n/evil.com',
    ' javascript:alert(1)',
    'https:/\\evil.com',
  ])('blocks %j', (u) => {
    expect(isSafeActionUrl(u)).toBe(false);
  });
});
