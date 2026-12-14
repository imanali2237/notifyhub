import { Test } from '@nestjs/testing';
import { ConfigService } from '@nestjs/config';
import { getConnectionToken } from '@nestjs/mongoose';
import { ServiceUnavailableException } from '@nestjs/common';
import { createRequire } from 'node:module';
import { HealthController } from './health.controller.js';
import { PrismaService } from '../database/prisma.service.js';
import { REDIS } from '../redis/redis.constants.js';

const { version } = createRequire(import.meta.url)('../../package.json') as {
  version: string;
};

describe('HealthController', () => {
  const probes = { postgres: vi.fn(), mongo: vi.fn(), redis: vi.fn() };
  let controller: HealthController;

  beforeEach(async () => {
    for (const probe of Object.values(probes))
      probe.mockReset().mockResolvedValue('ok');
    const module = await Test.createTestingModule({
      controllers: [HealthController],
      providers: [
        { provide: PrismaService, useValue: { $queryRaw: probes.postgres } },
        {
          provide: getConnectionToken(),
          useValue: { db: { admin: () => ({ ping: probes.mongo }) } },
        },
        { provide: REDIS, useValue: { ping: probes.redis } },
        { provide: ConfigService, useValue: { get: () => 10 } },
      ],
    }).compile();
    controller = module.get(HealthController);
  });

  it('reports the root package version when all services are up', async () => {
    expect(await controller.check()).toEqual({
      status: 'ok',
      version,
      services: { postgres: 'up', mongo: 'up', redis: 'up' },
    });
  });

  it.each(['postgres', 'mongo', 'redis'] as const)(
    'keeps version and 503 status when %s is down',
    async (service) => {
      probes[service].mockRejectedValue(new Error('test outage'));
      const error = await controller.check().catch((error: unknown) => error);
      expect(error).toBeInstanceOf(ServiceUnavailableException);
      expect((error as ServiceUnavailableException).getStatus()).toBe(503);
      expect((error as ServiceUnavailableException).getResponse()).toEqual({
        status: 'error',
        version,
        services: {
          postgres: 'up',
          mongo: 'up',
          redis: 'up',
          [service]: 'down',
        },
      });
    },
  );

  it('retains the bounded probe timeout and version on an unresponsive service', async () => {
    probes.redis.mockImplementation(() => new Promise(() => {}));
    const error = await controller.check().catch((error: unknown) => error);
    expect((error as ServiceUnavailableException).getResponse()).toEqual({
      status: 'error',
      version,
      services: { postgres: 'up', mongo: 'up', redis: 'down' },
    });
  });
});
