import {
  ConnectionError,
  errorFromResponse,
  NotifyHubError,
  RateLimitError,
  TimeoutError,
} from './errors.js';
import { VERSION } from './version.js';

/** Statuses worth retrying: rate limited, or the server/proxy failed. */
const RETRYABLE_STATUSES = new Set([429, 500, 502, 503, 504]);
const BASE_DELAY_MS = 500;
const MAX_DELAY_MS = 8_000;
/** A Retry-After longer than this isn't waited for; the RateLimitError is thrown instead. */
const MAX_RETRY_AFTER_SECONDS = 60;

export interface HttpConfig {
  apiKey: string;
  baseUrl: string;
  timeoutMs: number;
  maxRetries: number;
  fetch: typeof fetch;
}

export interface HttpRequest {
  method: 'GET' | 'POST';
  path: string;
  body?: unknown;
  timeoutMs?: number;
  maxRetries?: number;
  signal?: AbortSignal;
}

/** Testing hook: how the client waits between retries. */
export let sleep = (ms: number, signal?: AbortSignal): Promise<void> =>
  new Promise((resolve, reject) => {
    if (signal?.aborted) return reject(signal.reason);
    const timer = setTimeout(() => {
      signal?.removeEventListener('abort', onAbort);
      resolve();
    }, ms);
    const onAbort = () => {
      clearTimeout(timer);
      reject(signal?.reason);
    };
    signal?.addEventListener('abort', onAbort, { once: true });
  });

/** Replaces the wait between retries (tests). */
export function setSleep(fn: typeof sleep): void {
  sleep = fn;
}

/**
 * Sends one request with retries. Only call it for requests that are safe to
 * repeat: GETs, and sends that carry an idempotency key.
 */
export async function request<T>(
  config: HttpConfig,
  req: HttpRequest,
): Promise<T> {
  const maxRetries = req.maxRetries ?? config.maxRetries;
  const timeoutMs = req.timeoutMs ?? config.timeoutMs;

  for (let attempt = 0; ; attempt++) {
    let error: NotifyHubError;
    let retryAfter: number | undefined;
    try {
      return await attemptOnce<T>(config, req, timeoutMs);
    } catch (err) {
      if (!(err instanceof NotifyHubError)) throw err; // caller aborted, or a bug
      error = err;
      retryAfter = err instanceof RateLimitError ? err.retryAfter : undefined;
    }

    const retryable =
      error instanceof ConnectionError ||
      (error.status !== undefined && RETRYABLE_STATUSES.has(error.status));
    const waitTooLong =
      retryAfter !== undefined && retryAfter > MAX_RETRY_AFTER_SECONDS;
    if (!retryable || waitTooLong || attempt >= maxRetries) throw error;

    await sleep(retryDelay(attempt, retryAfter), req.signal);
  }
}

/** Retry-After when the server sent one, else exponential backoff with jitter. */
export function retryDelay(
  attempt: number,
  retryAfterSeconds?: number,
): number {
  if (retryAfterSeconds !== undefined) return retryAfterSeconds * 1000;
  const exponential = Math.min(MAX_DELAY_MS, BASE_DELAY_MS * 2 ** attempt);
  return exponential / 2 + Math.random() * (exponential / 2);
}

async function attemptOnce<T>(
  config: HttpConfig,
  req: HttpRequest,
  timeoutMs: number,
): Promise<T> {
  const timeout = AbortSignal.timeout(timeoutMs);
  const signal = req.signal ? AbortSignal.any([req.signal, timeout]) : timeout;

  let res: Response;
  try {
    res = await config.fetch(`${config.baseUrl}${req.path}`, {
      method: req.method,
      headers: {
        'x-api-key': config.apiKey,
        accept: 'application/json',
        'user-agent': `notifyhub-node/${VERSION}`,
        ...(req.body !== undefined && { 'content-type': 'application/json' }),
      },
      body: req.body !== undefined ? JSON.stringify(req.body) : undefined,
      // Never follow redirects: fetch would resend the x-api-key header (and
      // the body) to wherever the redirect points, even another host.
      redirect: 'manual',
      signal,
    });
  } catch (err) {
    // The caller cancelled: rethrow their reason as is, never retry.
    if (req.signal?.aborted) throw req.signal.reason;
    if (timeout.aborted) {
      throw new TimeoutError(
        `No response from NotifyHub within ${timeoutMs} ms`,
        {
          cause: err,
        },
      );
    }
    throw new ConnectionError(
      `Could not reach NotifyHub at ${config.baseUrl}: ${(err as Error).message}`,
      { cause: err },
    );
  }

  if (isRedirect(res)) {
    const location = res.headers.get('location');
    throw new NotifyHubError(
      `NotifyHub answered with a redirect${location ? ` to ${location}` : ''}. ` +
        'Set baseUrl to the final address (e.g. https://...): the API key is never sent to a redirect target.',
      { status: res.status },
    );
  }

  const body = await readBody(res);
  if (res.ok) return body as T;
  throw errorFromResponse(
    res.status,
    body,
    res.statusText,
    parseRetryAfter(res),
  );
}

function isRedirect(res: Response): boolean {
  // 'opaqueredirect' is what a browser-like fetch returns for redirect: 'manual'.
  return (
    res.type === 'opaqueredirect' || (res.status >= 300 && res.status < 400)
  );
}

async function readBody(res: Response): Promise<unknown> {
  const text = await res.text().catch(() => '');
  if (!text) return undefined;
  try {
    return JSON.parse(text) as unknown;
  } catch {
    return text; // e.g. an HTML error page from a proxy
  }
}

/** Retry-After in seconds (integer form; the date form is rare and ignored). */
function parseRetryAfter(res: Response): number | undefined {
  const header = res.headers.get('retry-after');
  if (header === null || header.trim() === '') return undefined;
  const value = Number(header);
  return Number.isFinite(value) && value >= 0 ? value : undefined;
}
