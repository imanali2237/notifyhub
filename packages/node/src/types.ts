/** The two channels NotifyHub delivers. */
export type Channel = 'email' | 'in_app';

/** Lifecycle of a notification: queued → processing → sent, or retrying → … → failed. */
export type NotificationStatus =
  'queued' | 'processing' | 'retrying' | 'sent' | 'failed';

/** Who receives the notification. */
export interface Recipient {
  /** Your app's own id for this user (1–200 characters). Required on every send. */
  subscriberId: string;
  /** Required when sending on the email channel. */
  email?: string;
  /** Available in templates as `{{subscriber.name}}`. */
  name?: string;
}

/**
 * Email content. Every field is a Handlebars template: `{{orderId}}` comes from
 * `payload`, `{{subscriber.name}}` / `{{subscriber.email}}` from `to`.
 * Send `html`, `text`, or both.
 */
export interface EmailContent {
  subject: string;
  /** Values inserted here are HTML-escaped. */
  html?: string;
  /** Plain-text version. */
  text?: string;
}

/** An in-app inbox message. Handlebars templates, shown as plain text. */
export interface InAppContent {
  title?: string;
  body: string;
  /**
   * Where the message leads when clicked: a path in your app (`/orders/{{orderId}}`)
   * or a full http(s) URL. The start must be written literally.
   */
  actionUrl?: string;
}

/** Content per channel; each channel you include creates its own notification. */
export interface ChannelsContent {
  email?: EmailContent;
  in_app?: InAppContent;
}

interface SendCommon {
  to: Recipient;
  /** Values for the `{{placeholders}}` in the templates. */
  payload?: Record<string, unknown>;
  /**
   * The same key within the server's IDEMPOTENCY_TTL_SECONDS (default 24 h)
   * never sends twice. If you leave it out, the client generates one per call
   * so its own retries are safe; pass your own (e.g. `order-A42-shipped`) to
   * make retries of the whole operation safe too.
   */
  idempotencyKey?: string;
}

/** Input of `trigger()`: send on one or several channels. */
export interface TriggerInput extends SendCommon {
  /** What happened in your app: lowercase letters/digits separated by `-`, `_` or `.`. */
  event: string;
  channels: ChannelsContent;
}

/** Input of `email.send()`. `to.email` is required. */
export interface SendEmailInput extends SendCommon, EmailContent {
  /** Shown in logs. Defaults to `email.send`. */
  event?: string;
}

/** Input of `inApp.send()`. */
export interface SendInAppInput extends SendCommon, InAppContent {
  /** Shown in logs. Defaults to `in_app.send`. */
  event?: string;
}

/** What every send method returns. */
export interface TriggerResult {
  /**
   * `queued`: accepted, will be sent shortly.
   * `duplicate`: this idempotencyKey was already used; nothing was re-sent and
   * these are the original notifications.
   */
  status: 'queued' | 'duplicate';
  /** Groups the notifications created by one call. */
  transactionId: string;
  /** One per channel. Pass `notificationId` to `notifications.get()`. */
  notifications: { channel: Channel; notificationId: string }[];
}

/** One status change in a notification's history. */
export interface NotificationEvent {
  status: NotificationStatus;
  /** ISO 8601 timestamp. */
  at: string;
  meta?: Record<string, unknown>;
}

/** A notification and its delivery history, from `notifications.get()`. */
export interface Notification {
  id: string;
  transactionId: string;
  tenantId: string;
  environment: 'test' | 'live';
  event: string;
  channel: Channel;
  recipient: Recipient;
  payload: Record<string, unknown>;
  /** Templates as received. */
  content: Record<string, string>;
  /** What was actually sent, after rendering. Set once sent. */
  rendered?: Record<string, string>;
  status: NotificationStatus;
  attempts: number;
  lastError?: string;
  /** Provider that sent it, e.g. `smtp`, `brevo` or `inbox`. */
  provider?: string;
  providerMessageId?: string;
  idempotencyKey?: string;
  /** Every status change, oldest first. */
  events: NotificationEvent[];
  createdAt: string;
  updatedAt: string;
}

/** A subscriber token for the in-app inbox UI, from `inbox.createToken()`. */
export interface InboxToken {
  /** Give this to the browser; it only opens this subscriber's inbox. */
  token: string;
  subscriberId: string;
  /** ISO 8601 timestamp. */
  expiresAt: string;
}

/** Which tenant an API key belongs to, from `apiKeys.current()`. */
export interface ApiKeyInfo {
  tenantId: string;
  tenantName: string;
  apiKeyId: string;
  environment: 'test' | 'live';
}

/** Options for `new NotifyHub()`. */
export interface NotifyHubOptions {
  /** An API key (`nh_live_…` or `nh_test_…`). Keep it on your server. */
  apiKey: string;
  /** Where your NotifyHub server is, e.g. `https://notify.example.com`. */
  baseUrl: string;
  /** Per-attempt timeout in milliseconds. Default 10 000. */
  timeoutMs?: number;
  /**
   * Retries after a network error, timeout, 429 or 5xx response, with
   * exponential backoff (or the server's Retry-After). Default 2. 0 = off.
   */
  maxRetries?: number;
  /** A custom fetch implementation (tests, proxies). Defaults to the global fetch. */
  fetch?: typeof fetch;
}

/** Per-call options, the last argument of every method. */
export interface RequestOptions {
  /** Overrides the client's `timeoutMs` for this call. */
  timeoutMs?: number;
  /** Overrides the client's `maxRetries` for this call. */
  maxRetries?: number;
  /** Cancels the call (and any retries). */
  signal?: AbortSignal;
}
