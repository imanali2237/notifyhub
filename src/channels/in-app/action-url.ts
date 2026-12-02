/** Stand-in origin for resolving relative links; never contacted. */
const BASE = 'https://app.invalid';

/** ASCII control characters: browsers strip tabs and newlines inside URLs. */
// oxlint-disable-next-line no-control-regex
const CONTROL_CHARS = /[\u0000-\u001f\u007f]/;

/**
 * True for a link the inbox may open: a path that stays in your app
 * (`/orders/A42`) or an absolute http(s) URL.
 *
 * Checked on the RENDERED link, because a payload value can change where a
 * template like `/{{path}}` leads: `//evil.com`, `/\evil.com` and
 * `/<tab>/evil.com` all look like paths but browsers open them as another site.
 */
export function isSafeActionUrl(url: string): boolean {
  if (CONTROL_CHARS.test(url)) return false;
  let parsed: URL;
  try {
    parsed = new URL(url, BASE);
  } catch {
    return false;
  }
  // A path must resolve to the app itself, not to another host.
  if (url.startsWith('/')) return parsed.origin === BASE;
  return (
    /^https?:\/\//i.test(url) &&
    (parsed.protocol === 'https:' || parsed.protocol === 'http:')
  );
}
