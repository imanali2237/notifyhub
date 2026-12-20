import { randomUUID } from 'node:crypto';
import { Inject, Injectable, UnauthorizedException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import type { Redis } from 'ioredis';
import { PrismaService } from '../database/prisma.service.js';
import { REDIS } from '../redis/redis.constants.js';
import { REVOKED_SESSION_KEY_PREFIX } from './auth.constants.js';
import type { AuthUser, JwtPayload } from './auth.interfaces.js';

interface SessionOwner {
  id: string;
  tenantId: string;
  email: string;
  tokenVersion: number;
}

/**
 * Login tokens (JWTs) that can be taken back before they expire:
 *  - each token has an id (jti); logging out puts that id on a deny list in
 *    Redis until the token would have expired anyway
 *  - each token carries the user's tokenVersion; raising it (password change,
 *    "log out everywhere") ends every session of that user at once
 */
@Injectable()
export class SessionsService {
  constructor(
    private readonly jwt: JwtService,
    private readonly prisma: PrismaService,
    @Inject(REDIS) private readonly redis: Redis,
  ) {}

  async issue(user: SessionOwner): Promise<{ token: string; expiresAt: Date }> {
    const payload: JwtPayload = {
      sub: user.id,
      tenantId: user.tenantId,
      email: user.email,
      ver: user.tokenVersion,
      jti: randomUUID(),
    };
    const token = await this.jwt.signAsync(payload);
    const { exp } = this.jwt.decode<{ exp: number }>(token);
    return { token, expiresAt: new Date(exp * 1000) };
  }

  /** The user behind a token, if it is valid, unexpired and not taken back. */
  async verify(token: string): Promise<AuthUser> {
    let payload: JwtPayload & { exp: number };
    try {
      payload = await this.jwt.verifyAsync(token);
    } catch {
      throw new UnauthorizedException('Invalid or expired token');
    }
    // Tokens from before sessions could be revoked have no id: log in again.
    if (!payload.jti || typeof payload.ver !== 'number') {
      throw new UnauthorizedException('Invalid or expired token');
    }

    const [revoked, user] = await Promise.all([
      this.redis.exists(REVOKED_SESSION_KEY_PREFIX + payload.jti),
      this.prisma.user.findUnique({
        where: { id: payload.sub },
        select: { tokenVersion: true },
      }),
    ]);
    if (revoked || !user || user.tokenVersion !== payload.ver) {
      throw new UnauthorizedException('Session ended. Log in again.');
    }

    return {
      userId: payload.sub,
      tenantId: payload.tenantId,
      email: payload.email,
      sessionId: payload.jti,
      expiresAt: new Date(payload.exp * 1000),
    };
  }

  /** Ends one session (log out). */
  async revoke(user: AuthUser): Promise<void> {
    const ttl = Math.ceil((user.expiresAt.getTime() - Date.now()) / 1000);
    if (ttl <= 0) return;
    await this.redis.set(
      REVOKED_SESSION_KEY_PREFIX + user.sessionId,
      '1',
      'EX',
      ttl,
    );
  }

  /** Ends every session of the user (log out everywhere, password change). */
  async revokeAll(userId: string): Promise<void> {
    await this.prisma.user.update({
      where: { id: userId },
      data: { tokenVersion: { increment: 1 } },
    });
  }
}
