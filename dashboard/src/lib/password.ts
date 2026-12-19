/** Mirrors the server's rule (src/auth/password/password-policy.ts). */
export const PASSWORD_MIN_LENGTH = 10;
export const PASSWORD_MAX_LENGTH = 128;

export type Strength = 'tooShort' | 'fair' | 'good' | 'strong';

/**
 * A rough hint while typing: longer passwords and more kinds of characters
 * score higher. The server makes the real decision (it also refuses commonly
 * breached passwords).
 */
export function passwordStrength(password: string): Strength {
  if (password.length < PASSWORD_MIN_LENGTH) return 'tooShort';
  const kinds = [/[a-z]/, /[A-Z]/, /\d/, /[^a-zA-Z\d]/].filter((re) =>
    re.test(password),
  ).length;
  const score =
    (password.length >= 14 ? 1 : 0) +
    (password.length >= 20 ? 1 : 0) +
    (kinds >= 3 ? 1 : 0);
  if (score >= 2) return 'strong';
  if (score === 1) return 'good';
  return 'fair';
}
