/** One message in a subscriber's inbox, as the NotifyHub API returns it. */
export interface InboxMessage {
  id: string;
  title: string | null;
  /** Plain text: render it as text, never as HTML. */
  body: string;
  /** A path in your app (`/orders/A42`) or an http(s) URL, if the message links somewhere. */
  actionUrl: string | null;
  read: boolean;
  /** ISO 8601 timestamp, or null while unread. */
  readAt: string | null;
  /** ISO 8601 timestamp. */
  createdAt: string;
}

/**
 * What `getToken` may return: the subscriber token itself, an object with the
 * token and its expiry (what the Node SDK's `inbox.createToken()` returns), or
 * that object as a JSON string. Without `expiresAt`, the expiry is read from
 * the token.
 */
export type TokenResult =
  string | { token: string; expiresAt?: string | number | Date };

/** Fetches a fresh subscriber token from YOUR backend. */
export type GetToken = () => TokenResult | Promise<TokenResult>;

/** Everything the inbox UI shows, as one immutable snapshot. */
export interface InboxState {
  /** `idle` before start, `loading` during the first load, then `ready` (or `error`). */
  status: 'idle' | 'loading' | 'ready' | 'error';
  /** Newest first. */
  messages: InboxMessage[];
  unreadCount: number;
  /** More (older) messages can be loaded with `loadMore()`. */
  hasMore: boolean;
  loadingMore: boolean;
  /** The last error (loading, marking read, or the token), if any. */
  error: Error | null;
  /** Live updates are connected. */
  connected: boolean;
}

/** The parts of a Socket.IO client socket the inbox uses (replaceable in tests). */
export interface InboxSocket {
  readonly connected: boolean;
  readonly active: boolean;
  connect(): unknown;
  disconnect(): unknown;
  on(event: string, listener: (...args: any[]) => void): unknown;
  off(event?: string): unknown;
}

/** Creates the socket: `io(url, options)` from socket.io-client by default. */
export type SocketFactory = (
  url: string,
  options: {
    auth: (cb: (data: { token: string }) => void) => void;
    autoConnect: false;
    transports?: string[];
  },
) => InboxSocket;

export interface InboxClientOptions {
  /** Your NotifyHub server, e.g. `https://notify.example.com`. */
  baseUrl: string;
  /** Returns a subscriber token for the logged-in user, from your backend. */
  getToken: GetToken;
  /** Messages per page. Default 20 (max 100). */
  pageSize?: number;
  /** Custom fetch (tests). Defaults to the global fetch. */
  fetch?: typeof fetch;
  /** Custom socket factory (tests). Defaults to socket.io-client's `io`. */
  socketFactory?: SocketFactory;
}
