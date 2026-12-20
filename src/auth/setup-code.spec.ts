import { deriveSetupCode, setupCodeMatches } from './setup-code.js';

describe('setup code', () => {
  const secret = 'a'.repeat(32);

  it('is the same for the same secret, different for another', () => {
    expect(deriveSetupCode(secret)).toBe(deriveSetupCode(secret));
    expect(deriveSetupCode(secret)).not.toBe(deriveSetupCode('b'.repeat(32)));
  });

  it('looks like XXXX-XXXX-XXXX-XXXX', () => {
    expect(deriveSetupCode(secret)).toMatch(/^[0-9A-F]{4}(-[0-9A-F]{4}){3}$/);
  });

  it('matches regardless of case, spaces and dashes', () => {
    const code = deriveSetupCode(secret);
    expect(setupCodeMatches(code, code)).toBe(true);
    expect(setupCodeMatches(code.toLowerCase().replace(/-/g, ' '), code)).toBe(
      true,
    );
  });

  it('refuses a missing or wrong code', () => {
    const code = deriveSetupCode(secret);
    expect(setupCodeMatches(undefined, code)).toBe(false);
    expect(setupCodeMatches('', code)).toBe(false);
    expect(setupCodeMatches('0000-0000-0000-0000', code)).toBe(false);
    expect(setupCodeMatches(code.slice(0, -1), code)).toBe(false);
  });
});
