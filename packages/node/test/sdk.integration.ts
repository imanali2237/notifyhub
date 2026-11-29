import {
  AuthError,
  NotifyHub,
  ValidationError,
  type Notification,
} from '../src/index.js';

// Runs against a real NotifyHub server with email (e.g. SMTP → Mailpit) and
// in-app enabled:
//   NOTIFYHUB_URL=http://localhost:3000 NOTIFYHUB_API_KEY=nh_test_... npm run test:integration
const baseUrl = process.env.NOTIFYHUB_URL ?? '';
const apiKey = process.env.NOTIFYHUB_API_KEY ?? '';

describe.runIf(baseUrl && apiKey)(
  'NotifyHub SDK against a running server',
  () => {
    const nh = new NotifyHub({ apiKey, baseUrl });
    const subscriberId = `sdk-it-${Date.now()}`;

    /** Polls until the worker has finished with the notification. */
    async function waitUntilDone(id: string): Promise<Notification> {
      for (let i = 0; i < 60; i++) {
        const n = await nh.notifications.get(id);
        if (n.status === 'sent' || n.status === 'failed') return n;
        await new Promise((r) => setTimeout(r, 250));
      }
      throw new Error(`notification ${id} was not processed in time`);
    }

    it('apiKeys.current', async () => {
      const info = await nh.apiKeys.current();
      expect(info.apiKeyId).toBeTruthy();
      expect(['test', 'live']).toContain(info.environment);
    });

    it('email.send → sent', async () => {
      const result = await nh.email.send({
        to: { subscriberId, email: 'sdk-test@example.com', name: 'SDK' },
        payload: { orderId: 'A42' },
        subject: 'Order {{orderId}}',
        text: 'Hi {{subscriber.name}}, order {{orderId}} shipped.',
      });
      expect(result.status).toBe('queued');
      const n = await waitUntilDone(result.notifications[0].notificationId);
      expect(n.status).toBe('sent');
      expect(n.rendered?.subject).toBe('Order A42');
    });

    it('inApp.send → sent, and a subscriber token for the inbox', async () => {
      const result = await nh.inApp.send({
        to: { subscriberId },
        title: 'Hello',
        body: 'From the SDK',
        actionUrl: '/orders/A42',
      });
      const n = await waitUntilDone(result.notifications[0].notificationId);
      expect(n.status).toBe('sent');
      expect(n.provider).toBe('inbox');

      const token = await nh.inbox.createToken(subscriberId);
      expect(token.subscriberId).toBe(subscriberId);
      const inbox = await fetch(`${baseUrl}/v1/inbox/messages`, {
        headers: { authorization: `Bearer ${token.token}` },
      }).then((r) => r.json() as Promise<{ messages: { body: string }[] }>);
      expect(inbox.messages[0].body).toBe('From the SDK');
    });

    it('trigger on both channels; the same idempotency key is a duplicate', async () => {
      const input = {
        event: 'sdk-test',
        idempotencyKey: `sdk-it-${Date.now()}`,
        to: { subscriberId, email: 'sdk-test@example.com' },
        channels: {
          email: { subject: 'Both', text: 'Email' },
          in_app: { body: 'In-app' },
        },
      };
      const first = await nh.trigger(input);
      expect(first.status).toBe('queued');
      expect(first.notifications.map((n) => n.channel).sort()).toEqual([
        'email',
        'in_app',
      ]);
      const again = await nh.trigger(input);
      expect(again.status).toBe('duplicate');
      expect(again.transactionId).toBe(first.transactionId);
    });

    it('typed errors', async () => {
      await expect(
        nh.email.send({
          to: { subscriberId },
          subject: 'No address',
          text: 'x',
        }),
      ).rejects.toBeInstanceOf(ValidationError);

      const bad = new NotifyHub({ apiKey: 'nh_test_invalid', baseUrl });
      await expect(bad.apiKeys.current()).rejects.toBeInstanceOf(AuthError);
    });
  },
);
