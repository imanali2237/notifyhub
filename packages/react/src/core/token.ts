import type { GetToken, TokenResult } from './types.js';

/** Refresh a token this long before it expires. */
const REFRESH_BEFORE_MS = 60_000;
/** A token with less than this left is treated as expired. */
const MIN_REMAINING_MS = 5_000;

export interface Token {
  token: string;
  /** Epoch milliseconds, or undefined if unknown. */
  expiresAt: number | undefined;
}

/** Accepts every TokenResult shape and returns the token and its expiry. */
export function normalizeToken(result: TokenResult): Token {
  let value: unknown = result;
  if (typeof value === 'string' && value.trim().startsWith('{')) {
    try {
      value = JSON.parse(value) as unknown;
    } catch {
      /* not JSON: treat as the token */
    }
  }
  if (typeof value === 'string' && value.trim()) {
    const token = value.trim();
    return { token, expiresAt: jwtExpiry(token) };
  }
  const obj = value as { token?: unknown; expiresAt?: unknown } | null;
  if (obj && typeof obj.token === 'string' && obj.token) {
    const given =
      obj.expiresAt instanceof Date ||
      typeof obj.expiresAt === 'string' ||
      typeof obj.expiresAt === 'number'
        ? new Date(obj.expiresAt).getTime()
        : NaN;
    return {
      token: obj.token,
      expiresAt: Number.isFinite(given) ? given : jwtExpiry(obj.token),
    };
  }
  throw new Error(
    'getToken must return a subscriber token, or { token, expiresAt } (from inbox.createToken)',
  );
}

/** The `exp` claim of a JWT in epoch ms (read only, not verified: the server verifies). */
export function jwtExpiry(token: string): number | undefined {
  const payload = token.split('.')[1];
  if (!payload) return undefined;
  try {
    const json = atob(payload.replace(/-/g, '+').replace(/_/g, '/'));
    const exp = (JSON.parse(json) as { exp?: unknown }).exp;
    return typeof exp === 'number' ? exp * 1000 : undefined;
  } catch {
    return undefined;
  }
}

/**
 * Holds the current subscriber token: fetches it on first use, refreshes it a
 * minute before it expires, and lets callers force a refresh (after a 401 or a
 * refused WebSocket). Parallel callers share one getToken() call.
 */
export class TokenManager {
  private current: Token | undefined;
  private pending: Promise<Token> | undefined;
  private timer: ReturnType<typeof setTimeout> | undefined;
  private stopped = false;

  constructor(
    private readonly getToken: GetToken,
    private readonly onRefreshed: () => void = () => {},
  ) {}

  /** A valid token: the cached one, or a fresh one. */
  async get(forceRefresh = false): Promise<string> {
    const cur = this.current;
    const fresh =
      cur &&
      (cur.expiresAt === undefined ||
        cur.expiresAt - Date.now() > MIN_REMAINING_MS);
    if (!forceRefresh && fresh) return cur.token;
    return (await this.refresh()).token;
  }

  /** Forgets the cached token (e.g. the server refused it). */
  invalidate(): void {
    this.current = undefined;
  }

  stop(): void {
    this.stopped = true;
    clearTimeout(this.timer);
  }

  private refresh(): Promise<Token> {
    this.pending ??= (async () => {
      try {
        const token = normalizeToken(await this.getToken());
        if (!this.stopped) {
          this.current = token;
          this.schedule(token);
        }
        return token;
      } finally {
        this.pending = undefined;
      }
    })();
    return this.pending;
  }

  /** Refreshes ahead of expiry, so requests and reconnects never wait for it. */
  private schedule(token: Token): void {
    clearTimeout(this.timer);
    if (token.expiresAt === undefined) return;
    const delay = Math.max(
      MIN_REMAINING_MS,
      token.expiresAt - Date.now() - REFRESH_BEFORE_MS,
    );
    // setTimeout overflows above ~24.8 days; tokens are much shorter anyway.
    if (delay > 2 ** 31 - 1) return;
    this.timer = setTimeout(() => {
      this.refresh().then(this.onRefreshed, () => {
        /* the next request or reconnect retries */
      });
    }, delay);
  }
}
