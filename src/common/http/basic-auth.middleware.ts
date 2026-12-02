import { createHash, timingSafeEqual } from 'node:crypto';
import type { NextFunction, Request, Response } from 'express';

/** Hash first, so both sides have equal length for timingSafeEqual. */
const digest = (value: string) => createHash('sha256').update(value).digest();

const safeEqual = (a: string, b: string) =>
  timingSafeEqual(digest(a), digest(b));

export interface BasicAuthLockout {
  /** Wrong logins allowed per IP within `windowMs`, then 429. */
  maxFailures: number;
  windowMs: number;
  /** IPs tracked at most, so a flood of addresses can't exhaust memory. */
  maxTracked: number;
  now: () => number;
}

const DEFAULT_LOCKOUT: BasicAuthLockout = {
  maxFailures: 10,
  windowMs: 15 * 60_000,
  maxTracked: 10_000,
  now: Date.now,
};

/**
 * HTTP Basic auth: the browser shows its built-in login prompt and then sends
 * `Authorization: Basic base64(username:password)` with every request.
 * Used for browser pages that can't send a JWT header (e.g. the queue dashboard).
 * Only safe over HTTPS in production — Basic auth is encoded, not encrypted.
 *
 * Password guessing is limited: after `maxFailures` wrong logins from one IP
 * (default 10 per 15 minutes), that IP gets 429 until the window ends, even
 * with the right password. Counted in this process (the dashboard is an
 * admin page, so per-instance counting is enough).
 */
export function basicAuth(
  username: string,
  password: string,
  realm: string,
  lockout: Partial<BasicAuthLockout> = {},
) {
  const { maxFailures, windowMs, maxTracked, now } = {
    ...DEFAULT_LOCKOUT,
    ...lockout,
  };
  const failures = new Map<string, { count: number; resetAt: number }>();

  const recordFailure = (ip: string, at: number) => {
    const entry = failures.get(ip);
    if (entry) {
      entry.count++;
      return;
    }
    if (failures.size >= maxTracked) {
      for (const [key, value] of failures) {
        if (value.resetAt <= at) failures.delete(key);
      }
      // Still full: forget the oldest entry (Maps keep insertion order).
      if (failures.size >= maxTracked) {
        failures.delete(failures.keys().next().value!);
      }
    }
    failures.set(ip, { count: 1, resetAt: at + windowMs });
  };

  return (req: Request, res: Response, next: NextFunction) => {
    const ip = req.ip ?? req.socket.remoteAddress ?? 'unknown';
    const at = now();
    const entry = failures.get(ip);
    if (entry && entry.resetAt <= at) failures.delete(ip);
    else if (entry && entry.count >= maxFailures) {
      const retryAfter = Math.ceil((entry.resetAt - at) / 1000);
      res
        .status(429)
        .set('Retry-After', String(retryAfter))
        .send(`Too many failed logins. Try again in ${retryAfter} seconds`);
      return;
    }

    const [scheme, encoded] = (req.headers.authorization ?? '').split(' ');
    if (scheme === 'Basic' && encoded) {
      const decoded = Buffer.from(encoded, 'base64').toString('utf8');
      const separator = decoded.indexOf(':');
      const user = decoded.slice(0, separator);
      const pass = decoded.slice(separator + 1);
      // Check both (no short-circuit), so timing doesn't reveal which one was wrong.
      const userOk = safeEqual(user, username);
      const passOk = safeEqual(pass, password);
      if (separator !== -1 && userOk && passOk) return next();
      // Only real attempts count: the first visit has no credentials yet.
      recordFailure(ip, at);
    }
    res
      .status(401)
      .set('WWW-Authenticate', `Basic realm="${realm}", charset="UTF-8"`)
      .send('Authentication required');
  };
}
