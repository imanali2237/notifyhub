/**
 * True for links the inbox may open: a path in your app (`/orders/A42`) or an
 * http(s) URL. The server only accepts these, and this check keeps the UI safe
 * even if something else ends up in actionUrl (never `javascript:`).
 */
export function isSafeActionUrl(url: string | null | undefined): url is string {
  return typeof url === 'string' && /^(https?:\/\/[^/]|\/(?!\/))/i.test(url);
}
