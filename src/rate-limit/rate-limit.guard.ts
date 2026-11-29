import {
  type CanActivate,
  type ExecutionContext,
  HttpException,
  HttpStatus,
  Injectable,
  Logger,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Reflector } from '@nestjs/core';
import type { Request, Response } from 'express';
import { createHash } from 'node:crypto';
import type { ApiKeyRequest } from '../api-keys/api-keys.interfaces.js';
import type { Env } from '../config/env.js';
import {
  RATE_LIMIT_KEY_PREFIX,
  RATE_LIMIT_POLICIES,
  RATE_LIMIT_POLICY,
  type RateLimitPolicyName,
} from './rate-limit.constants.js';
import type { RateLimitSubject } from './rate-limit.interfaces.js';
import { RateLimitService } from './rate-limit.service.js';

/**
 * Counts the request against its route's policy (set by @RateLimit()) and
 * answers 429 with Retry-After once a counter goes over the limit.
 *
 * Every limited response carries X-RateLimit-Limit, X-RateLimit-Remaining and
 * X-RateLimit-Reset (seconds), for the counter closest to its limit.
 *
 * If Redis can't be reached the request is let through (and logged): sending
 * fails on its own without Redis, and login shouldn't break because of it.
 */
@Injectable()
export class RateLimitGuard implements CanActivate {
  private readonly logger = new Logger(RateLimitGuard.name);
  private readonly enabled: boolean;

  constructor(
    private readonly reflector: Reflector,
    private readonly limiter: RateLimitService,
    private readonly config: ConfigService<Env, true>,
  ) {
    this.enabled = config.get('RATE_LIMIT_ENABLED');
  }

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const name = this.reflector.get<RateLimitPolicyName | undefined>(
      RATE_LIMIT_POLICY,
      context.getHandler(),
    );
    if (!this.enabled || !name) return true;

    const policy = RATE_LIMIT_POLICIES[name];
    const { limit, windowSeconds } = this.config.get(policy.setting, {
      infer: true,
    });
    const http = context.switchToHttp();
    const req = http.getRequest<Request & ApiKeyRequest>();
    const res = http.getResponse<Response>();

    const keys = policy.by.flatMap((subject: RateLimitSubject) => {
      const value = subjectValue(subject, req);
      return value
        ? [`${RATE_LIMIT_KEY_PREFIX}:${name}:${subject}:${value}`]
        : [];
    });

    let counters;
    try {
      counters = await this.limiter.hit(keys, windowSeconds);
    } catch (err) {
      this.logger.warn(
        `Rate limit not checked (Redis unavailable): ${(err as Error).message}`,
      );
      return true;
    }
    if (counters.length === 0) return true;

    // The counter closest to (or furthest over) its limit decides.
    const tightest = counters.reduce((a, b) =>
      b.count > a.count ||
      (b.count === a.count && b.resetSeconds > a.resetSeconds)
        ? b
        : a,
    );
    res.setHeader('X-RateLimit-Limit', limit);
    res.setHeader('X-RateLimit-Remaining', Math.max(0, limit - tightest.count));
    res.setHeader('X-RateLimit-Reset', tightest.resetSeconds);

    const blocked = counters.filter((c) => c.count > limit);
    if (blocked.length === 0) return true;

    const retryAfter = Math.max(...blocked.map((c) => c.resetSeconds));
    res.setHeader('Retry-After', retryAfter);
    throw new HttpException(
      {
        statusCode: HttpStatus.TOO_MANY_REQUESTS,
        message: `Too many requests. Try again in ${retryAfter} seconds`,
        error: 'Too Many Requests',
      },
      HttpStatus.TOO_MANY_REQUESTS,
    );
  }
}

/** The value a request is counted by, or undefined if it doesn't have one. */
function subjectValue(
  subject: RateLimitSubject,
  req: Request & ApiKeyRequest,
): string | undefined {
  switch (subject) {
    case 'ip':
      // Express's req.ip honours X-Forwarded-For only when TRUST_PROXY=true (main.ts).
      return req.ip ?? req.socket.remoteAddress ?? 'unknown';
    case 'apiKey':
      return req.apiKey?.apiKeyId;
    case 'email': {
      // Guards run before validation, so normalise the way the DTO will.
      const email: unknown = (req.body as Record<string, unknown> | undefined)
        ?.email;
      if (typeof email !== 'string' || email.length > 320) return undefined;
      // Hashed: keeps addresses out of Redis key names.
      return createHash('sha256')
        .update(email.trim().toLowerCase())
        .digest('hex')
        .slice(0, 32);
    }
  }
}
