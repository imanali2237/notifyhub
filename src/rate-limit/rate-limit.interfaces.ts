/** A parsed RATE_LIMIT_* setting: at most `limit` requests per `windowSeconds`. */
export interface RateLimitSetting {
  limit: number;
  windowSeconds: number;
}

/** What a request is counted by. */
export type RateLimitSubject = 'ip' | 'email' | 'apiKey';

/** The result of counting one request against one counter. */
export interface RateLimitCounter {
  /** Requests counted in the current window, including this one. */
  count: number;
  /** Seconds until the window ends and the counter resets. */
  resetSeconds: number;
}
