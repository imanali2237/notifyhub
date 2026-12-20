import type { RateLimitSubject } from './rate-limit.interfaces.js';

/** Redis keys: rl:{policy}:{subject}:{value}, e.g. rl:login:ip:203.0.113.7 */
export const RATE_LIMIT_KEY_PREFIX = 'rl';

/** Metadata key that @RateLimit() sets and RateLimitGuard reads. */
export const RATE_LIMIT_POLICY = Symbol('RATE_LIMIT_POLICY');

/**
 * Every rate-limited route uses one of these policies. Each policy has its own
 * counters, and is counted separately by every subject it lists: a login is
 * refused when EITHER its IP or its email has used up RATE_LIMIT_LOGIN.
 */
export const RATE_LIMIT_POLICIES = {
  login: { setting: 'RATE_LIMIT_LOGIN', by: ['ip', 'email'] },
  changePassword: { setting: 'RATE_LIMIT_LOGIN', by: ['ip'] },
  signup: { setting: 'RATE_LIMIT_AUTH', by: ['ip'] },
  verifyEmail: { setting: 'RATE_LIMIT_AUTH', by: ['ip'] },
  resendOtp: { setting: 'RATE_LIMIT_AUTH', by: ['ip'] },
  // One shared budget for /v1/events/trigger, /v1/email/send and /v1/in-app/send.
  send: { setting: 'RATE_LIMIT_SEND', by: ['apiKey'] },
  inboxTokens: { setting: 'RATE_LIMIT_INBOX_TOKENS', by: ['apiKey'] },
} as const satisfies Record<
  string,
  {
    setting: `RATE_LIMIT_${string}`;
    by: readonly RateLimitSubject[];
  }
>;

export type RateLimitPolicyName = keyof typeof RATE_LIMIT_POLICIES;

/**
 * Counts one request on every key (KEYS) and returns [count1, ttl1, count2, ttl2...].
 * ARGV[1] = window in seconds. A new counter starts with the full window; the
 * TTL check also repairs a counter that somehow lost its expiry.
 * Atomic, so parallel requests (on any number of API instances) never miscount.
 */
export const HIT_RATE_LIMIT_SCRIPT = `
local window = tonumber(ARGV[1])
local result = {}
for i, key in ipairs(KEYS) do
  local count = redis.call('INCR', key)
  local ttl = redis.call('TTL', key)
  if count == 1 or ttl < 0 then
    redis.call('EXPIRE', key, window)
    ttl = window
  end
  result[#result + 1] = count
  result[#result + 1] = ttl
end
return result
`;
