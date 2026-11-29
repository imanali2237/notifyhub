/**
 * Base class of every error the client throws. `status` is the HTTP status
 * (undefined when no response arrived), `message` the server's message.
 */
export class NotifyHubError extends Error {
  override readonly name: string = 'NotifyHubError';
  /** HTTP status, or undefined when the request never got a response. */
  readonly status: number | undefined;
  /** Every message from the server (validation errors come as a list). */
  readonly messages: string[];
  /** The parsed response body, when there was one. */
  readonly body: unknown;

  constructor(
    message: string,
    options: {
      status?: number;
      messages?: string[];
      body?: unknown;
      cause?: unknown;
    } = {},
  ) {
    super(message, { cause: options.cause });
    this.status = options.status;
    this.messages = options.messages ?? [message];
    this.body = options.body;
  }
}

/** 400: the request is invalid (bad field, channel not enabled, template error). Don't retry it unchanged. */
export class ValidationError extends NotifyHubError {
  override readonly name = 'ValidationError';
}

/** 401 / 403: missing, invalid or revoked API key. */
export class AuthError extends NotifyHubError {
  override readonly name = 'AuthError';
}

/** 404: not found, or it belongs to another tenant. */
export class NotFoundError extends NotifyHubError {
  override readonly name = 'NotFoundError';
}

/** 429: too many requests for this API key, after the client's retries. */
export class RateLimitError extends NotifyHubError {
  override readonly name = 'RateLimitError';
  /** Seconds to wait before trying again (the Retry-After header), if sent. */
  readonly retryAfter: number | undefined;

  constructor(
    message: string,
    options: ConstructorParameters<typeof NotifyHubError>[1] & {
      retryAfter?: number;
    } = {},
  ) {
    super(message, options);
    this.retryAfter = options.retryAfter;
  }
}

/** 5xx: the server failed (503 = Redis/queue unavailable, nothing saved). Retried automatically first. */
export class ServerError extends NotifyHubError {
  override readonly name = 'ServerError';
}

/** The server couldn't be reached (DNS, refused connection, reset…). Retried automatically first. */
export class ConnectionError extends NotifyHubError {
  override readonly name: string = 'ConnectionError';
}

/** No response within `timeoutMs`. Retried automatically first. */
export class TimeoutError extends ConnectionError {
  override readonly name = 'TimeoutError';
}

/** Turns an error response into the matching error class. */
export function errorFromResponse(
  status: number,
  body: unknown,
  statusText: string,
  retryAfter: number | undefined,
): NotifyHubError {
  const raw = (body as { message?: unknown } | undefined)?.message;
  const messages = Array.isArray(raw)
    ? raw.map(String)
    : typeof raw === 'string'
      ? [raw]
      : [statusText || `HTTP ${status}`];
  const message = messages.join('; ');
  const options = { status, messages, body };

  if (status === 400 || status === 422)
    return new ValidationError(message, options);
  if (status === 401 || status === 403) return new AuthError(message, options);
  if (status === 404) return new NotFoundError(message, options);
  if (status === 429)
    return new RateLimitError(message, { ...options, retryAfter });
  if (status >= 500) return new ServerError(message, options);
  return new NotifyHubError(message, options);
}
