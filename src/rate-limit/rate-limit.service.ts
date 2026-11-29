import { Inject, Injectable } from '@nestjs/common';
import { Redis } from 'ioredis';
import { REDIS } from '../redis/redis.constants.js';
import { HIT_RATE_LIMIT_SCRIPT } from './rate-limit.constants.js';
import type { RateLimitCounter } from './rate-limit.interfaces.js';

/**
 * Fixed-window counters in Redis, shared by every API instance.
 *
 *   rl:{policy}:{subject}:{value}   integer   TTL = the policy's window
 */
@Injectable()
export class RateLimitService {
  constructor(@Inject(REDIS) private readonly redis: Redis) {}

  /** Counts one request on each key (one round trip) and returns every counter. */
  async hit(
    keys: string[],
    windowSeconds: number,
  ): Promise<RateLimitCounter[]> {
    if (keys.length === 0) return [];
    const flat = (await this.redis.eval(
      HIT_RATE_LIMIT_SCRIPT,
      keys.length,
      ...keys,
      windowSeconds,
    )) as number[];
    return keys.map((_, i) => ({
      count: flat[i * 2],
      resetSeconds: flat[i * 2 + 1],
    }));
  }
}
