import { Test } from '@nestjs/testing';
import type { INestApplication } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { randomUUID } from 'node:crypto';
import type { Redis } from 'ioredis';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import { AppModule } from './../src/app.module.js';
import type { Env } from './../src/config/env.js';
import { REDIS } from './../src/redis/redis.constants.js';

// Needs the local infra running: npm run infra:up
// Two API instances sharing one Redis, like a scaled-out deployment.
describe('Rate limiting (e2e, 2 API instances)', () => {
  let apps: INestApplication<App>[];
  let limit: number;

  const createApp = async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();
    const app = moduleRef.createNestApplication<NestExpressApplication>();
    app.set('trust proxy', 1); // TRUST_PROXY=true, so tests can pick the client IP
    await app.init();
    return app as unknown as INestApplication<App>;
  };

  /** One wrong-password login, alternating between the two instances. */
  const login = (i: number, email: string, ip: string) =>
    request(apps[i % 2].getHttpServer())
      .post('/v1/auth/login')
      .set('X-Forwarded-For', ip)
      .send({ email, password: 'wrong-password' });

  /** A random documentation-range IPv6 address, so runs never share counters. */
  const randomIp = () =>
    `2001:db8::${randomUUID().split('-').slice(1, 4).join(':')}`;

  beforeAll(async () => {
    apps = [await createApp(), await createApp()];
    const config = apps[0].get<ConfigService<Env, true>>(ConfigService);
    limit = config.get('RATE_LIMIT_LOGIN').limit;

    // Start from clean login counters (earlier local runs share this Redis).
    const redis = apps[0].get<Redis>(REDIS);
    const keys = await redis.keys('rl:login:*');
    if (keys.length) await redis.del(...keys);
  });

  afterAll(async () => {
    await Promise.all(apps.map((app) => app.close()));
  });

  it('wrong password up to the limit → 401, then 429 with Retry-After (per IP)', async () => {
    const ip = randomIp();
    for (let i = 0; i < limit; i++) {
      // A different email each time, so only the IP counter can trip.
      const res = await login(i, `${randomUUID()}@example.com`, ip);
      expect(res.status).toBe(401);
      expect(Number(res.headers['x-ratelimit-remaining'])).toBe(limit - i - 1);
    }

    const blocked = await login(limit, `${randomUUID()}@example.com`, ip);
    expect(blocked.status).toBe(429);
    expect(Number(blocked.headers['retry-after'])).toBeGreaterThan(0);
    expect(blocked.body).toMatchObject({ statusCode: 429 });

    // Another IP is not affected.
    await login(0, `${randomUUID()}@example.com`, randomIp()).expect(401);
  });

  it('the same email from many IPs is limited too (per email)', async () => {
    const email = `${randomUUID()}@example.com`;
    for (let i = 0; i < limit; i++) {
      await login(i, email, randomIp()).expect(401);
    }
    // Case and spaces don't make it a different email.
    const blocked = await login(limit, ` ${email.toUpperCase()} `, randomIp());
    expect(blocked.status).toBe(429);
  });
});
