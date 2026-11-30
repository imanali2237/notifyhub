import { io } from 'socket.io-client';
import { TokenManager } from './token.js';
import type {
  InboxClientOptions,
  InboxMessage,
  InboxSocket,
  InboxState,
  SocketFactory,
} from './types.js';

const DEFAULT_PAGE_SIZE = 20;
/** Waits between reconnect attempts after the server refused the socket. */
const RECONNECT_DELAYS_MS = [1_000, 2_000, 5_000, 10_000, 30_000];

/** Server → browser events on the /inbox namespace. */
const EVENTS = {
  message: 'notification',
  unreadCount: 'unread_count',
} as const;

interface Page {
  messages: InboxMessage[];
  unreadCount: number;
  nextCursor: string | null;
}

/** Before start(), and what hooks show outside a provider or during SSR. */
export const INITIAL_STATE: InboxState = {
  status: 'idle',
  messages: [],
  unreadCount: 0,
  hasMore: false,
  loadingMore: false,
  error: null,
  connected: false,
};

/** An error from the inbox API, with the HTTP status. */
export class InboxApiError extends Error {
  override readonly name = 'InboxApiError';
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
  }
}

/**
 * Framework-agnostic inbox for ONE subscriber: loads messages over REST, keeps
 * them live over the /inbox WebSocket, and refreshes the subscriber token on
 * its own. React's provider wraps it; other frameworks can use it directly:
 *
 *   const inbox = new InboxClient({ baseUrl, getToken });
 *   inbox.subscribe(() => render(inbox.getState()));
 *   inbox.start();
 */
export class InboxClient {
  private state: InboxState = INITIAL_STATE;
  private readonly listeners = new Set<() => void>();
  private readonly tokens: TokenManager;
  private readonly baseUrl: string;
  private readonly pageSize: number;
  private readonly fetchImpl: typeof fetch;
  private readonly socketFactory: SocketFactory;
  private socket: InboxSocket | undefined;
  private nextCursor: string | null = null;
  private reconnectTimer: ReturnType<typeof setTimeout> | undefined;
  private reconnectAttempt = 0;
  private hasConnected = false;
  private stopped = false;

  constructor(options: InboxClientOptions) {
    if (!options.baseUrl || !/^https?:\/\//.test(options.baseUrl)) {
      throw new Error('baseUrl must start with http:// or https://');
    }
    this.baseUrl = options.baseUrl.replace(/\/+$/, '');
    this.pageSize = Math.min(
      100,
      Math.max(1, options.pageSize ?? DEFAULT_PAGE_SIZE),
    );
    this.fetchImpl = options.fetch ?? ((...args) => globalThis.fetch(...args));
    this.socketFactory =
      options.socketFactory ?? (io as unknown as SocketFactory);
    this.tokens = new TokenManager(options.getToken);
  }

  // ── State (works with React's useSyncExternalStore) ──

  getState = (): InboxState => this.state;

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };

  private set(patch: Partial<InboxState>): void {
    this.state = { ...this.state, ...patch };
    for (const listener of this.listeners) listener();
  }

  // ── Lifecycle ──

  /** Loads the first page and connects for live updates. */
  start(): void {
    if (this.socket || this.stopped) return;
    this.set({ status: 'loading' });
    void this.reload();
    this.connect();
  }

  /** Disconnects and stops every timer. The client can't be restarted. */
  stop(): void {
    this.stopped = true;
    clearTimeout(this.reconnectTimer);
    this.tokens.stop();
    this.socket?.off();
    this.socket?.disconnect();
    this.socket = undefined;
    this.listeners.clear();
  }

  // ── Actions ──

  /** Loads the newest page again (also run after every reconnect, to catch up). */
  async reload(): Promise<void> {
    try {
      const page = await this.fetchPage();
      if (this.stopped) return;
      this.nextCursor = page.nextCursor;
      this.set({
        status: 'ready',
        messages: mergeNewest(page.messages, this.state.messages),
        unreadCount: page.unreadCount,
        hasMore: page.nextCursor !== null,
        error: null,
      });
    } catch (err) {
      if (this.stopped) return;
      this.set({
        status: this.state.status === 'ready' ? 'ready' : 'error',
        error: toError(err),
      });
    }
  }

  /** Loads the next (older) page. */
  async loadMore(): Promise<void> {
    if (!this.nextCursor || this.state.loadingMore) return;
    this.set({ loadingMore: true });
    try {
      const page = await this.fetchPage(this.nextCursor);
      if (this.stopped) return;
      this.nextCursor = page.nextCursor;
      const known = new Set(this.state.messages.map((m) => m.id));
      this.set({
        messages: [
          ...this.state.messages,
          ...page.messages.filter((m) => !known.has(m.id)),
        ],
        unreadCount: page.unreadCount,
        hasMore: page.nextCursor !== null,
        loadingMore: false,
        error: null,
      });
    } catch (err) {
      if (!this.stopped) this.set({ loadingMore: false, error: toError(err) });
    }
  }

  /** Marks one message read (shown at once; undone if the server refuses). */
  async markRead(id: string): Promise<void> {
    const before = this.state;
    const target = before.messages.find((m) => m.id === id);
    if (target?.read) return;
    if (target) {
      this.set({
        messages: before.messages.map((m) =>
          m.id === id
            ? { ...m, read: true, readAt: new Date().toISOString() }
            : m,
        ),
        unreadCount: Math.max(0, before.unreadCount - 1),
      });
    }
    try {
      await this.api(
        `/v1/inbox/messages/${encodeURIComponent(id)}/read`,
        'POST',
      );
    } catch (err) {
      if (this.stopped) return;
      this.set({
        messages: before.messages,
        unreadCount: before.unreadCount,
        error: toError(err),
      });
    }
  }

  /** Marks every message read (shown at once; reloaded if the server refuses). */
  async markAllRead(): Promise<void> {
    const now = new Date().toISOString();
    this.set({
      messages: this.state.messages.map((m) =>
        m.read ? m : { ...m, read: true, readAt: now },
      ),
      unreadCount: 0,
    });
    try {
      const res = await this.api<{ unreadCount: number }>(
        '/v1/inbox/read-all',
        'POST',
      );
      if (!this.stopped) this.set({ unreadCount: res.unreadCount });
    } catch (err) {
      if (this.stopped) return;
      this.set({ error: toError(err) });
      await this.reload();
    }
  }

  // ── REST ──

  private fetchPage(before?: string): Promise<Page> {
    const query = new URLSearchParams({ limit: String(this.pageSize) });
    if (before) query.set('before', before);
    return this.api<Page>(`/v1/inbox/messages?${query.toString()}`, 'GET');
  }

  /** Calls the inbox API; on 401 gets a new token and tries once more. */
  private async api<T>(path: string, method: 'GET' | 'POST'): Promise<T> {
    for (let attempt = 0; ; attempt++) {
      const token = await this.tokens.get(attempt > 0);
      const res = await this.fetchImpl(`${this.baseUrl}${path}`, {
        method,
        headers: {
          authorization: `Bearer ${token}`,
          accept: 'application/json',
        },
      });
      if (res.status === 401 && attempt === 0) {
        this.tokens.invalidate();
        continue;
      }
      const body = (await res.json().catch(() => undefined)) as
        (T & { message?: unknown }) | undefined;
      if (!res.ok) {
        const message =
          typeof body?.message === 'string'
            ? body.message
            : `Inbox request failed (${res.status})`;
        throw new InboxApiError(message, res.status);
      }
      return body as T;
    }
  }

  // ── WebSocket ──

  private connect(): void {
    const socket = this.socketFactory(`${this.baseUrl}/inbox`, {
      // Called on every (re)connect, so a reconnect always uses a current token.
      auth: (cb) => {
        this.tokens.get().then(
          (token) => cb({ token }),
          (err: unknown) => {
            this.set({ error: toError(err) });
            cb({ token: '' }); // refused by the server → retried below
          },
        );
      },
      autoConnect: false,
    });
    this.socket = socket;

    socket.on('connect', () => {
      this.reconnectAttempt = 0;
      this.set({ connected: true });
      // Messages may have arrived while we were offline.
      if (this.hasConnected) void this.reload();
      this.hasConnected = true;
    });

    socket.on('disconnect', (reason: string) => {
      this.set({ connected: false });
      // The server closes the socket when the token expires; Socket.IO doesn't
      // reconnect on its own after that, so reconnect with a fresh token.
      if (reason === 'io server disconnect') this.retryConnect();
      // Other reasons (network lost, server restarting) reconnect automatically.
    });

    socket.on('connect_error', () => {
      this.set({ connected: false });
      // socket.active is false when the server refused us (bad or expired
      // token): Socket.IO won't retry, so get a new token and retry with backoff.
      // When it's true, it's a network problem and Socket.IO is already retrying.
      if (!socket.active) this.retryConnect();
    });

    socket.on(
      EVENTS.message,
      (data: { message: InboxMessage; unreadCount: number }) => {
        if (this.state.messages.some((m) => m.id === data.message.id)) return;
        this.set({
          messages: [data.message, ...this.state.messages],
          unreadCount: data.unreadCount,
        });
      },
    );

    socket.on(EVENTS.unreadCount, (data: { unreadCount: number }) => {
      // Everything was read in another tab: clear the unread dots here too.
      const messages =
        data.unreadCount === 0 && this.state.messages.some((m) => !m.read)
          ? this.state.messages.map((m) => (m.read ? m : { ...m, read: true }))
          : this.state.messages;
      this.set({ unreadCount: data.unreadCount, messages });
    });

    socket.connect();
  }

  /** Reconnects with a new token, waiting longer after each failed attempt. */
  private retryConnect(): void {
    if (this.stopped || !this.socket) return;
    this.tokens.invalidate();
    clearTimeout(this.reconnectTimer);
    const delay =
      RECONNECT_DELAYS_MS[
        Math.min(this.reconnectAttempt, RECONNECT_DELAYS_MS.length - 1)
      ];
    this.reconnectAttempt++;
    this.reconnectTimer = setTimeout(() => this.socket?.connect(), delay);
  }
}

/**
 * Combines a freshly loaded first page with what's already shown: the page's
 * version of each message wins, older messages already loaded are kept.
 */
function mergeNewest(
  page: InboxMessage[],
  current: InboxMessage[],
): InboxMessage[] {
  if (current.length === 0 || page.length === 0) return page;
  const inPage = new Set(page.map((m) => m.id));
  const oldestInPage = page[page.length - 1].createdAt;
  const older = current.filter(
    (m) => !inPage.has(m.id) && m.createdAt < oldestInPage,
  );
  return [...page, ...older];
}

function toError(err: unknown): Error {
  return err instanceof Error ? err : new Error(String(err));
}
