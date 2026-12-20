import { COMMON_PASSWORDS } from './common-passwords.js';

/** Applies to new passwords (signup, password change), not to logging in. */
export const PASSWORD_MIN_LENGTH = 10;
export const PASSWORD_MAX_LENGTH = 128;

const COMMON = new Set(COMMON_PASSWORDS);

/**
 * Why a new password is refused, or null if it's fine: too short or too long,
 * a commonly breached password, or built from the user's own email address.
 */
export function passwordProblem(
  password: string,
  email: string,
): string | null {
  // The DTOs check length too; this keeps the rule even where they don't run.
  if (
    password.length < PASSWORD_MIN_LENGTH ||
    password.length > PASSWORD_MAX_LENGTH
  ) {
    return `The password must be ${PASSWORD_MIN_LENGTH} to ${PASSWORD_MAX_LENGTH} characters long.`;
  }
  const lower = password.toLowerCase();
  if (COMMON.has(lower)) {
    return 'This password is too common: it appears in lists of breached passwords. Choose another one.';
  }
  const name = email.split('@')[0]?.toLowerCase() ?? '';
  if (name.length >= 3 && lower.includes(name)) {
    return 'The password must not contain your email address.';
  }
  return null;
}
