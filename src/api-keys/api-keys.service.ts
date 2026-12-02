import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Env } from '../config/env.js';
import { PrismaService } from '../database/prisma.service.js';
import { API_KEY_PUBLIC_SELECT } from './api-keys.constants.js';
import { generateApiKey } from './utils/api-key.util.js';
import type { CreateApiKeyDto } from './dto/create-api-key.dto.js';

/**
 * Every method takes tenantId from the caller's JWT (never from the request body),
 * and every query filters by it. That's what stops tenant A from listing or
 * revoking tenant B's keys.
 */
@Injectable()
export class ApiKeysService {
  /** Stops a leaked dashboard session from minting thousands of keys. */
  private readonly maxActiveKeys: number;

  constructor(
    private readonly prisma: PrismaService,
    config: ConfigService<Env, true>,
  ) {
    this.maxActiveKeys = config.get('API_KEYS_MAX_ACTIVE_PER_TENANT');
  }

  async create(tenantId: string, dto: CreateApiKeyDto) {
    const active = await this.prisma.apiKey.count({
      where: { tenantId, revokedAt: null },
    });
    if (active >= this.maxActiveKeys) {
      throw new BadRequestException(
        `You can have at most ${this.maxActiveKeys} active API keys. Revoke one first.`,
      );
    }

    const environment = dto.environment ?? 'live';
    const { key, prefix, hash } = generateApiKey(environment);

    const apiKey = await this.prisma.apiKey.create({
      data: { tenantId, name: dto.name, environment, prefix, keyHash: hash },
      select: API_KEY_PUBLIC_SELECT,
    });

    return {
      ...apiKey,
      key, // the only time the full key ever leaves the server
      warning: 'Copy this key now. You will not be able to see it again.',
    };
  }

  /** For GET /v1/api-keys/current; the guard doesn't load it on every request. */
  async tenantName(tenantId: string): Promise<string> {
    const tenant = await this.prisma.tenant.findUniqueOrThrow({
      where: { id: tenantId },
      select: { name: true },
    });
    return tenant.name;
  }

  list(tenantId: string) {
    return this.prisma.apiKey.findMany({
      where: { tenantId },
      select: API_KEY_PUBLIC_SELECT,
      orderBy: { createdAt: 'desc' },
    });
  }

  /**
   * Soft delete: we set revokedAt instead of deleting the row, so the dashboard
   * can still show "revoked on <date>" and logs can still say which key was used.
   */
  async revoke(tenantId: string, id: string) {
    // `tenantId` in the WHERE: another tenant's key id simply "doesn't exist" here.
    const { count } = await this.prisma.apiKey.updateMany({
      where: { id, tenantId, revokedAt: null },
      data: { revokedAt: new Date() },
    });
    if (count === 0) {
      throw new NotFoundException('API key not found or already revoked');
    }
    return { message: 'API key revoked. It stops working immediately.' };
  }
}
