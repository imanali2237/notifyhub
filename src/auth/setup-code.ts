import { createHmac, timingSafeEqual } from 'node:crypto';

/**
 * The code that protects the very first signup on a production server: only
 * someone who can read the server's logs (or set SETUP_CODE) can create the
 * admin account, not whoever finds a fresh installation first.
 *
 * Without SETUP_CODE it's derived from JWT_SECRET: the same on every API
 * instance and across restarts, with nothing to store. Format: XXXX-XXXX-XXXX-XXXX
 * (64 bits; signup is rate limited, so it can't be guessed).
 */
export function deriveSetupCode(jwtSecret: string): string {
  const hex = createHmac('sha256', jwtSecret)
    .update('notifyhub-setup-code')
    .digest('hex')
    .slice(0, 16)
    .toUpperCase();
  return hex.match(/.{4}/g)!.join('-');
}

/** Case, spaces and dashes don't matter, so a code copied from the logs always works. */
export function setupCodeMatches(
  input: string | undefined,
  code: string,
): boolean {
  if (!input) return false;
  const normalize = (v: string) => v.replace(/[\s-]/g, '').toUpperCase();
  const a = Buffer.from(normalize(input));
  const b = Buffer.from(normalize(code));
  return a.length === b.length && timingSafeEqual(a, b);
}
