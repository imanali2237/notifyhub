import { UnauthorizedException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import type { Redis } from 'ioredis';
import type { PrismaService } from '../database/prisma.service.js';
import { SessionsService } from './sessions.service.js';

const USER = {
  id: 'u1',
  tenantId: 't1',
  email: 'ali@myshop.com',
  tokenVersion: 3,
};

function setup(
  current = { tokenVersion: 3 } as { tokenVersion: number } | null,
) {
  const revoked = new Map<string, number>();
  const redis = {
    exists: vi.fn(async (key: string) => (revoked.has(key) ? 1 : 0)),
    set: vi.fn(async (key: string, _v: string, _ex: string, ttl: number) => {
      revoked.set(key, ttl);
      return 'OK';
    }),
  } as unknown as Redis;
  const update = vi.fn(async () => undefined);
  const prisma = {
    user: { findUnique: vi.fn(async () => current), update },
  } as unknown as PrismaService;
  const jwt = new JwtService({
    secret: 's'.repeat(32),
    signOptions: { expiresIn: '1h', algorithm: 'HS256' },
    verifyOptions: { algorithms: ['HS256'] },
  });
  return {
    sessions: new SessionsService(jwt, prisma, redis),
    jwt,
    update,
    revoked,
  };
}

describe('SessionsService', () => {
  it('issues a token that verifies back to the user', async () => {
    const { sessions } = setup();
    const { token, expiresAt } = await sessions.issue(USER);
    const user = await sessions.verify(token);
    expect(user).toMatchObject({
      userId: 'u1',
      tenantId: 't1',
      email: USER.email,
    });
    expect(user.expiresAt).toEqual(expiresAt);
    expect(expiresAt.getTime()).toBeGreaterThan(Date.now() + 59 * 60_000);
  });

  it('gives every session its own id', async () => {
    const { sessions } = setup();
    const a = await sessions.verify((await sessions.issue(USER)).token);
    const b = await sessions.verify((await sessions.issue(USER)).token);
    expect(a.sessionId).not.toBe(b.sessionId);
  });

  it('refuses a logged-out session, until it would have expired anyway', async () => {
    const { sessions, revoked } = setup();
    const { token } = await sessions.issue(USER);
    const user = await sessions.verify(token);

    await sessions.revoke(user);

    await expect(sessions.verify(token)).rejects.toThrow(UnauthorizedException);
    const ttl = revoked.get(`auth:revoked:${user.sessionId}`)!;
    expect(ttl).toBeGreaterThan(3500);
    expect(ttl).toBeLessThanOrEqual(3600);
  });

  it('refuses tokens from an older token version (log out everywhere)', async () => {
    const { sessions } = setup({ tokenVersion: 4 });
    const { token } = await sessions.issue(USER); // issued with version 3
    await expect(sessions.verify(token)).rejects.toThrow('Session ended');
  });

  it('refuses tokens of a deleted account', async () => {
    const { sessions } = setup(null);
    const { token } = await sessions.issue(USER);
    await expect(sessions.verify(token)).rejects.toThrow(UnauthorizedException);
  });

  it('refuses tokens issued before sessions could be revoked (no id)', async () => {
    const { sessions, jwt } = setup();
    const old = await jwt.signAsync({
      sub: 'u1',
      tenantId: 't1',
      email: USER.email,
    });
    await expect(sessions.verify(old)).rejects.toThrow(
      'Invalid or expired token',
    );
  });

  it('refuses a forged or garbled token', async () => {
    const { sessions } = setup();
    const { token } = await sessions.issue(USER);
    await expect(sessions.verify(token.slice(0, -2) + 'xx')).rejects.toThrow(
      'Invalid or expired token',
    );
  });

  it('log out everywhere raises the token version', async () => {
    const { sessions, update } = setup();
    await sessions.revokeAll('u1');
    expect(update).toHaveBeenCalledWith({
      where: { id: 'u1' },
      data: { tokenVersion: { increment: 1 } },
    });
  });
});
