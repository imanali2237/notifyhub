/** ASCII control characters: browsers strip tabs and newlines inside URLs. */
// oxlint-disable-next-line no-control-regex
const CONTROL_CHARS = /[\u0000-\u001f\u007f]/;

/** Stand-in origin for checking where a path leads; never contacted. */
const BASE = 'https://app.invalid';

/**
 * True for links the inbox may open: a path in your app (`/orders/A42`) or an
 * http(s) URL. The server only accepts these, and this check keeps the UI safe
 * even if something else ends up in actionUrl: never `javascript:`, and never
 * a "path" that browsers open as another site (`//evil.com`, `/\evil.com`).
 */
export function isSafeActionUrl(url: string | null | undefined): url is string {
  if (typeof url !== 'string' || CONTROL_CHARS.test(url)) return false;
  let parsed: URL;
  try {
    parsed = new URL(url, BASE);
  } catch {
    return false;
  }
  if (url.startsWith('/')) return parsed.origin === BASE;
  return (
    /^https?:\/\//i.test(url) &&
    (parsed.protocol === 'https:' || parsed.protocol === 'http:')
  );
}
