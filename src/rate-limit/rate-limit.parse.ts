import type { RateLimitSetting } from './rate-limit.interfaces.js';

const UNIT_SECONDS = { s: 1, m: 60, h: 60 * 60 } as const;

/**
 * Parses a rate limit setting: "<requests>/<window>", window in s, m or h.
 *   "10/15m" → { limit: 10, windowSeconds: 900 }
 * Returns undefined when the value is malformed.
 */
export function parseRateLimit(value: string): RateLimitSetting | undefined {
  const match = /^\s*(\d+)\s*\/\s*(\d+)\s*([smh])\s*$/.exec(value);
  if (!match) return undefined;
  const limit = Number(match[1]);
  const windowSeconds =
    Number(match[2]) * UNIT_SECONDS[match[3] as keyof typeof UNIT_SECONDS];
  if (limit < 1 || windowSeconds < 1) return undefined;
  return { limit, windowSeconds };
}
