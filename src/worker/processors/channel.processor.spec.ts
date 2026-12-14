import { Test } from '@nestjs/testing';
import { Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Job } from 'bullmq';
import type { NotificationJobData } from '../../queues/queues.interfaces.js';
import { NotificationsService } from '../../notifications/notifications.service.js';
import { ProviderRegistry } from '../../providers/provider.registry.js';
import { EmailProcessor } from './email.processor.js';
import { InAppProcessor } from './in-app.processor.js';

describe('ChannelProcessor recipient logs', () => {
  afterEach(() => vi.restoreAllMocks());

  async function deliver(
    address: string,
    logRecipients: boolean,
    inApp = false,
  ) {
    const logger = vi
      .spyOn(Logger.prototype, 'log')
      .mockImplementation(() => {});
    const recipient = { email: address, subscriberId: 'member-a' };
    const notifications = {
      findById: vi.fn().mockResolvedValue({
        status: 'pending',
        recipient,
        content: { subject: 'Hi', text: 'Hello' },
        payload: {},
        tenantId: 'tenant-a',
        environment: 'test',
      }),
      markProcessing: vi.fn().mockResolvedValue(undefined),
      markSent: vi.fn().mockResolvedValue(undefined),
    };
    const providers = {
      isEnabled: () => true,
      send: vi.fn().mockResolvedValue({
        success: true,
        providerId: inApp ? 'inbox' : 'smtp',
        providerMessageId: 'message-a',
        failedAttempts: [],
      }),
    };
    const processorClass = inApp ? InAppProcessor : EmailProcessor;
    const module = await Test.createTestingModule({
      providers: [
        processorClass,
        { provide: NotificationsService, useValue: notifications },
        { provide: ProviderRegistry, useValue: providers },
        { provide: ConfigService, useValue: { get: () => logRecipients } },
      ],
    }).compile();
    const processor = module.get<EmailProcessor | InAppProcessor>(
      processorClass,
    );
    const result = await processor.process({
      data: { notificationId: 'notification-a' },
      attemptsMade: 0,
      opts: { attempts: 3 },
    } as Job<NotificationJobData>);
    expect(result).toEqual({
      provider: inApp ? 'inbox' : 'smtp',
      providerMessageId: 'message-a',
    });
    expect(notifications.markSent).toHaveBeenCalledOnce();
    expect(recipient).toEqual({ email: address, subscriberId: 'member-a' });
    return { logger, providers };
  }

  it.each([
    ['sara@example.com', 's***@example.com'],
    ['a@b.co', 'a***@b.co'],
    ['user+tag@example.com', 'u***@example.com'],
    ['équipe@example.com', 'é***@example.com'],
    ['missing-at', '***'],
    ['@example.com', '***'],
  ])(
    'masks %s only in the success log when disabled',
    async (address, masked) => {
      const { logger, providers } = await deliver(address, false);
      expect(logger).toHaveBeenCalledWith(
        `✓ email notification-a sent to ${masked} via smtp (attempt 1)`,
      );
      expect(providers.send).toHaveBeenCalledWith(
        'email',
        expect.objectContaining({ to: address }),
      );
    },
  );

  it('keeps the existing full-address log when enabled', async () => {
    const { logger } = await deliver('sara@example.com', true);
    expect(logger).toHaveBeenCalledWith(
      '✓ email notification-a sent to sara@example.com via smtp (attempt 1)',
    );
  });

  it('keeps subscriber-id logs unchanged for in-app deliveries', async () => {
    const { logger } = await deliver('sara@example.com', false, true);
    expect(logger).toHaveBeenCalledWith(
      '✓ in_app notification-a sent to member-a via inbox (attempt 1)',
    );
  });
});
