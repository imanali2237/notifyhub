import { randomUUID } from 'node:crypto';
import { ValidationPipe } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import argon2 from 'argon2';
import request from 'supertest';
import { AppModule } from './../src/app.module.js';
import { PrismaService } from './../src/database/prisma.service.js';

// Needs the local infra running: npm run infra:up
describe('Dashboard sessions (e2e)', () => {
  let app: NestExpressApplication;
  let prisma: PrismaService;
  const PASSWORD = 'correct-horse-battery';

  /** Each request from its own IP, so the per-IP login limit never trips. */
  const ip = () => `2001:db8::${randomUUID().split('-').slice(1, 4).join(':')}`;
  const http = () => request(app.getHttpServer());

  /** A new account, created directly in the database (signup may be closed). */
  async function createUser() {
    const email = `session-${randomUUID()}@example.com`;
    await prisma.user.create({
      data: {
        email,
        passwordHash: await argon2.hash(PASSWORD),
        emailVerifiedAt: new Date(),
        tenant: { create: { name: 'Sessions test' } },
      },
    });
    return email;
  }

  /** Logs in the dashboard way; returns the cookie to send back. */
  async function sessionCookie(email: string, password = PASSWORD) {
    const res = await http()
      .post('/v1/auth/session')
      .set('X-Forwarded-For', ip())
      .send({ email, password })
      .expect(200);
    return [res.headers['set-cookie']![0].split(';')[0]];
  }

  async function bearer(email: string, password = PASSWORD) {
    const res = await http()
      .post('/v1/auth/login')
      .set('X-Forwarded-For', ip())
      .send({ email, password })
      .expect(200);
    return `Bearer ${res.body.accessToken as string}`;
  }

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();
    app = moduleRef.createNestApplication<NestExpressApplication>();
    app.set('trust proxy', 1);
    // As in main.ts.
    app.useGlobalPipes(
      new ValidationPipe({
        whitelist: true,
        forbidNonWhitelisted: true,
        transform: true,
      }),
    );
    await app.init();
    prisma = app.get(PrismaService);
  });

  afterAll(async () => {
    await prisma.tenant.deleteMany({ where: { name: 'Sessions test' } });
    await app.close();
  });

  it('POST /v1/auth/session sets an httpOnly, SameSite=Strict cookie and returns no token', async () => {
    const email = await createUser();
    const res = await http()
      .post('/v1/auth/session')
      .set('X-Forwarded-For', ip())
      .send({ email, password: PASSWORD })
      .expect(200);

    expect(res.body.accessToken).toBeUndefined();
    expect(res.body.user.email).toBe(email);
    expect(new Date(res.body.expiresAt).getTime()).toBeGreaterThan(Date.now());
    const cookie = res.headers['set-cookie']![0];
    expect(cookie).toMatch(/^nh_session=[^;]+;/);
    expect(cookie).toMatch(/HttpOnly/);
    expect(cookie).toMatch(/SameSite=Strict/);
    expect(cookie).toMatch(/Path=\//);
  });

  it('the cookie works only together with the CSRF header', async () => {
    const cookie = await sessionCookie(await createUser());
    await http().get('/v1/auth/me').set('Cookie', cookie).expect(401);
    await http()
      .get('/v1/auth/me')
      .set('Cookie', cookie)
      .set('X-NotifyHub-CSRF', '1')
      .expect(200);
  });

  it('log out ends that session only', async () => {
    const email = await createUser();
    const cookie = await sessionCookie(email);
    const other = await bearer(email);

    const res = await http()
      .post('/v1/auth/logout')
      .set('Cookie', cookie)
      .set('X-NotifyHub-CSRF', '1')
      .expect(200);
    expect(res.headers['set-cookie']![0]).toMatch(/^nh_session=;/);

    // The same cookie, replayed, no longer works...
    await http()
      .get('/v1/auth/me')
      .set('Cookie', cookie)
      .set('X-NotifyHub-CSRF', '1')
      .expect(401);
    // ...but the user's other session still does.
    await http().get('/v1/auth/me').set('Authorization', other).expect(200);
  });

  it('log out everywhere ends every session', async () => {
    const email = await createUser();
    const a = await bearer(email);
    const b = await bearer(email);

    await http()
      .post('/v1/auth/logout-all')
      .set('Authorization', a)
      .expect(200);

    await http().get('/v1/auth/me').set('Authorization', a).expect(401);
    await http().get('/v1/auth/me').set('Authorization', b).expect(401);
    // Logging in again works.
    const fresh = await bearer(email);
    await http().get('/v1/auth/me').set('Authorization', fresh).expect(200);
  });

  it('change password checks the current one and the new one, then ends every session', async () => {
    const email = await createUser();
    const token = await bearer(email);
    const change = (body: object) =>
      http()
        .post('/v1/auth/change-password')
        .set('Authorization', token)
        .set('X-Forwarded-For', ip())
        .send(body);

    await change({
      currentPassword: 'wrong',
      newPassword: 'another-long-passphrase',
    })
      .expect(400)
      .expect(({ body }) => expect(body.message).toMatch(/Current password/));
    await change({ currentPassword: PASSWORD, newPassword: 'short' }).expect(
      400,
    );
    await change({ currentPassword: PASSWORD, newPassword: 'password123' })
      .expect(400)
      .expect(({ body }) => expect(body.message).toMatch(/too common/));

    await change({
      currentPassword: PASSWORD,
      newPassword: 'another-long-passphrase',
    }).expect(200);

    await http().get('/v1/auth/me').set('Authorization', token).expect(401);
    await http()
      .post('/v1/auth/login')
      .set('X-Forwarded-For', ip())
      .send({ email, password: PASSWORD })
      .expect(401);
    await bearer(email, 'another-long-passphrase');
  });

  it('refuses tokens from before sessions could be revoked', async () => {
    const email = await createUser();
    const user = await prisma.user.findUniqueOrThrow({ where: { email } });
    const secret = app.get(ConfigService).get<string>('JWT_SECRET');
    const old = await new JwtService({ secret }).signAsync({
      sub: user.id,
      tenantId: user.tenantId,
      email,
    });
    await http()
      .get('/v1/auth/me')
      .set('Authorization', `Bearer ${old}`)
      .expect(401);
  });

  it('signup refuses passwords under 10 characters', async () => {
    const res = await http()
      .post('/v1/auth/signup')
      .set('X-Forwarded-For', ip())
      .send({
        email: `short-${randomUUID()}@example.com`,
        password: 'nine-char',
        tenantName: 'Sessions test',
      })
      .expect(400);
    expect(JSON.stringify(res.body.message)).toMatch(/password/);
  });
});
