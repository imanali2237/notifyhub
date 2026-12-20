import type { Request, Response } from 'express';

/**
 * The dashboard's login lives in this cookie: httpOnly (page scripts can't
 * read it), SameSite=Strict (other websites' requests don't carry it), and
 * Secure whenever the request came over HTTPS.
 */
export const SESSION_COOKIE = 'nh_session';

/**
 * Requests authenticated by the cookie must also send this header. A browser
 * only lets the dashboard's own page set it (other sites would need a CORS
 * preflight, which the API never approves with credentials), so a forged
 * cross-site request can't use the cookie even if SameSite failed.
 */
export const CSRF_HEADER = 'x-notifyhub-csrf';

export function readSessionCookie(req: Request): string | undefined {
  const header = req.headers.cookie;
  if (!header) return undefined;
  for (const part of header.split(';')) {
    const eq = part.indexOf('=');
    if (eq === -1) continue;
    if (part.slice(0, eq).trim() === SESSION_COOKIE) {
      const value = part.slice(eq + 1).trim();
      try {
        return decodeURIComponent(value) || undefined;
      } catch {
        return undefined;
      }
    }
  }
  return undefined;
}

export function setSessionCookie(
  req: Request,
  res: Response,
  token: string,
  expiresAt: Date,
): void {
  res.cookie(SESSION_COOKIE, token, {
    httpOnly: true,
    sameSite: 'strict',
    secure: req.secure,
    path: '/',
    expires: expiresAt,
  });
}

export function clearSessionCookie(req: Request, res: Response): void {
  res.clearCookie(SESSION_COOKIE, {
    httpOnly: true,
    sameSite: 'strict',
    secure: req.secure,
    path: '/',
  });
}
