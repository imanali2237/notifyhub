import { passwordStrength } from '../src/lib/password';

describe('passwordStrength', () => {
  it.each([
    ['short', 'tooShort'],
    ['abcdefghij', 'fair'],
    ['abcdefghijklmn', 'good'],
    ['Abcdefgh1!', 'good'],
    ['correct horse battery staple', 'strong'],
    ['Abcdefghijk1!xyz', 'strong'],
  ] as const)('%s → %s', (password, expected) => {
    expect(passwordStrength(password)).toBe(expected);
  });
});
