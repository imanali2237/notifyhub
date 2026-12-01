import { randomUUID } from 'node:crypto';
import { NotifyHubError } from './errors.js';
import { request, type HttpConfig } from './http.js';
import type {
  ApiKeyInfo,
  InboxToken,
  Notification,
  NotifyHubOptions,
  RequestOptions,
  SendEmailInput,
  SendInAppInput,
  TriggerInput,
  TriggerResult,
} from './types.js';

const DEFAULT_TIMEOUT_MS = 10_000;
const DEFAULT_MAX_RETRIES = 2;

/**
 * NotifyHub client for your backend.
 *
 *   const nh = new NotifyHub({ apiKey: process.env.NOTIFYHUB_API_KEY!, baseUrl: 'https://notify.example.com' });
 *   await nh.email.send({ to: { subscriberId: 'u1', email: 'sara@example.com' }, subject: 'Hi', text: 'Hello!' });
 *
 * Uses an API key, so it's for servers only: never ship it to a browser. The
 * browser inbox uses a subscriber token from `inbox.createToken()` instead.
 */
export class NotifyHub {
  private readonly http: HttpConfig;

  /** Send an email: `nh.email.send({ to, subject, html, text })`. */
  readonly email: {
    send(
      input: SendEmailInput,
      options?: RequestOptions,
    ): Promise<TriggerResult>;
  };

  /** Send an in-app inbox message: `nh.inApp.send({ to, title, body, actionUrl })`. */
  readonly inApp: {
    send(
      input: SendInAppInput,
      options?: RequestOptions,
    ): Promise<TriggerResult>;
  };

  /** Look up a notification's status and history. */
  readonly notifications: {
    get(id: string, options?: RequestOptions): Promise<Notification>;
  };

  /** Subscriber tokens for the in-app inbox UI. */
  readonly inbox: {
    /**
     * Creates a token that opens one subscriber's inbox. Call it from your
     * backend when your user loads a page with the inbox, and pass the token
     * to the browser.
     */
    createToken(
      subscriberId: string,
      options?: RequestOptions,
    ): Promise<InboxToken>;
  };

  /** Information about the API key in use. */
  readonly apiKeys: {
    /** Which tenant and environment (test/live) this key belongs to. */
    current(options?: RequestOptions): Promise<ApiKeyInfo>;
  };

  constructor(options: NotifyHubOptions) {
    if (typeof (globalThis as { window?: unknown }).window !== 'undefined') {
      throw new NotifyHubError(
        'The NotifyHub client uses an API key and must only run on a server. ' +
          'In the browser, use a subscriber token (inbox.createToken) instead.',
      );
    }
    if (!options?.apiKey) {
      throw new NotifyHubError('apiKey is required');
    }
    if (!options.baseUrl || !/^https?:\/\//.test(options.baseUrl)) {
      throw new NotifyHubError(
        'baseUrl is required and must start with http:// or https://, e.g. https://notify.example.com',
      );
    }
    const fetchImpl = options.fetch ?? globalThis.fetch;
    if (typeof fetchImpl !== 'function') {
      throw new NotifyHubError(
        'No fetch available: use Node.js 20+ or pass the fetch option',
      );
    }

    this.http = {
      apiKey: options.apiKey,
      baseUrl: options.baseUrl.replace(/\/+$/, ''),
      timeoutMs: options.timeoutMs ?? DEFAULT_TIMEOUT_MS,
      maxRetries: options.maxRetries ?? DEFAULT_MAX_RETRIES,
      fetch: fetchImpl,
    };

    this.email = {
      send: (input, opts) => this.send('/v1/email/send', input, opts),
    };
    this.inApp = {
      send: (input, opts) => this.send('/v1/in-app/send', input, opts),
    };
    this.notifications = {
      get: (id, opts) =>
        this.get<Notification>(
          `/v1/notifications/${encodeURIComponent(id)}`,
          opts,
        ),
    };
    this.inbox = {
      createToken: (subscriberId, opts) =>
        this.post<InboxToken>('/v1/inbox/tokens', { subscriberId }, opts),
    };
    this.apiKeys = {
      current: (opts) => this.get<ApiKeyInfo>('/v1/api-keys/current', opts),
    };
  }

  /**
   * Sends on one or several channels; each channel creates its own notification.
   *
   *   await nh.trigger({
   *     event: 'order-shipped',
   *     to: { subscriberId: 'u1', email: 'sara@example.com', name: 'Sara' },
   *     payload: { orderId: 'A42' },
   *     channels: {
   *       email: { subject: 'Order {{orderId}} shipped', text: 'Hi {{subscriber.name}}!' },
   *       in_app: { title: 'Order shipped', body: 'Order {{orderId}} is on its way', actionUrl: '/orders/{{orderId}}' },
   *     },
   *   });
   */
  trigger(
    input: TriggerInput,
    options?: RequestOptions,
  ): Promise<TriggerResult> {
    return this.send('/v1/events/trigger', input, options);
  }

  /**
   * Every send carries an idempotency key (the caller's, or one generated here
   * once per call), so the automatic retries can never send twice.
   */
  private send(
    path: string,
    input: object & { idempotencyKey?: string },
    options?: RequestOptions,
  ): Promise<TriggerResult> {
    return this.post<TriggerResult>(
      path,
      { ...input, idempotencyKey: input.idempotencyKey ?? randomUUID() },
      options,
    );
  }

  private get<T>(path: string, options?: RequestOptions): Promise<T> {
    return request<T>(this.http, { method: 'GET', path, ...options });
  }

  private post<T>(
    path: string,
    body: unknown,
    options?: RequestOptions,
  ): Promise<T> {
    return request<T>(this.http, { method: 'POST', path, body, ...options });
  }
}
