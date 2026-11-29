import { HttpException, type ExecutionContext } from '@nestjs/common';
import type { ConfigService } from '@nestjs/config';
import { Reflector } from '@nestjs/core';
import type { Env } from '../config/env.js';
import type { RateLimitPolicyName } from './rate-limit.constants.js';
import { RateLimitGuard } from './rate-limit.guard.js';
import type { RateLimitCounter } from './rate-limit.interfaces.js';
import type { RateLimitService } from './rate-limit.service.js';

const settings = {
  RATE_LIMIT_ENABLED: true,
  RATE_LIMIT_LOGIN: { limit: 10, windowSeconds: 900 },
  RATE_LIMIT_SEND: { limit: 100, windowSeconds: 60 },
};

function setup(opts: {
  policy?: RateLimitPolicyName;
  counters?: RateLimitCounter[];
  hitError?: Error;
  enabled?: boolean;
  req?: Record<string, unknown>;
}) {
  const reflector = new Reflector();
  vi.spyOn(reflector, 'get').mockReturnValue(opts.policy);
  const hit = vi.fn(async (keys: string[], _windowSeconds: number) => {
    if (opts.hitError) throw opts.hitError;
    return opts.counters ?? keys.map(() => ({ count: 1, resetSeconds: 60 }));
  });
  const config = {
    get: (key: keyof typeof settings) =>
      key === 'RATE_LIMIT_ENABLED' ? (opts.enabled ?? true) : settings[key],
  } as unknown as ConfigService<Env, true>;
  const guard = new RateLimitGuard(
    reflector,
    { hit } as unknown as RateLimitService,
    config,
  );

  const headers: Record<string, unknown> = {};
  const req = { ip: '203.0.113.7', socket: {}, body: {}, ...opts.req };
  const res = { setHeader: (k: string, v: unknown) => (headers[k] = v) };
  const context = {
    getHandler: () => () => undefined,
    switchToHttp: () => ({ getRequest: () => req, getResponse: () => res }),
  } as unknown as ExecutionContext;
  return { guard, hit, headers, context };
}

describe('RateLimitGuard', () => {
  it('routes without @RateLimit() are not counted', async () => {
    const { guard, hit, context } = setup({});
    await expect(guard.canActivate(context)).resolves.toBe(true);
    expect(hit).not.toHaveBeenCalled();
  });

  it('RATE_LIMIT_ENABLED=false turns it off', async () => {
    const { guard, hit, context } = setup({ policy: 'login', enabled: false });
    await expect(guard.canActivate(context)).resolves.toBe(true);
    expect(hit).not.toHaveBeenCalled();
  });

  it('login is counted per IP and per (normalised, hashed) email', async () => {
    const a = setup({
      policy: 'login',
      req: { body: { email: ' Ali@X.com' } },
    });
    const b = setup({ policy: 'login', req: { body: { email: 'ali@x.com' } } });
    await a.guard.canActivate(a.context);
    await b.guard.canActivate(b.context);

    const [keys, window] = a.hit.mock.calls[0];
    expect(window).toBe(900);
    expect(keys[0]).toBe('rl:login:ip:203.0.113.7');
    expect(keys[1]).toMatch(/^rl:login:email:[0-9a-f]{32}$/);
    expect(keys[1]).not.toContain('ali');
    expect(b.hit.mock.calls[0][0]).toEqual(keys);
  });

  it('a login without a string email is counted by IP only', async () => {
    const { guard, hit, context } = setup({
      policy: 'login',
      req: { body: { email: 42 } },
    });
    await guard.canActivate(context);
    expect(hit.mock.calls[0][0]).toEqual(['rl:login:ip:203.0.113.7']);
  });

  it('sending is counted per API key', async () => {
    const { guard, hit, context } = setup({
      policy: 'send',
      req: { apiKey: { apiKeyId: 'key_1' } },
    });
    await guard.canActivate(context);
    expect(hit).toHaveBeenCalledWith(['rl:send:apiKey:key_1'], 60);
  });

  it('under the limit: allowed, with X-RateLimit-* headers', async () => {
    const { guard, headers, context } = setup({
      policy: 'login',
      counters: [
        { count: 3, resetSeconds: 800 },
        { count: 7, resetSeconds: 500 },
      ],
    });
    await expect(guard.canActivate(context)).resolves.toBe(true);
    expect(headers).toEqual({
      'X-RateLimit-Limit': 10,
      'X-RateLimit-Remaining': 3,
      'X-RateLimit-Reset': 500,
    });
  });

  it('exactly at the limit is still allowed', async () => {
    const { guard, context } = setup({
      policy: 'login',
      counters: [{ count: 10, resetSeconds: 100 }],
    });
    await expect(guard.canActivate(context)).resolves.toBe(true);
  });

  it('over the limit on either counter: 429 with Retry-After', async () => {
    const { guard, headers, context } = setup({
      policy: 'login',
      counters: [
        { count: 2, resetSeconds: 890 },
        { count: 11, resetSeconds: 420 },
      ],
    });
    const error = await guard.canActivate(context).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(HttpException);
    expect((error as HttpException).getStatus()).toBe(429);
    expect(headers['Retry-After']).toBe(420);
    expect(headers['X-RateLimit-Remaining']).toBe(0);
  });

  it('Redis down: the request is let through', async () => {
    const { guard, context } = setup({
      policy: 'login',
      hitError: new Error('Connection is closed.'),
    });
    await expect(guard.canActivate(context)).resolves.toBe(true);
  });
});
