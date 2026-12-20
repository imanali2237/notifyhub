import { passwordProblem } from './password-policy.js';

describe('passwordProblem', () => {
  it('accepts a long, uncommon password', () => {
    expect(
      passwordProblem('correct-horse-battery', 'ali@myshop.com'),
    ).toBeNull();
  });

  it.each(['password123', 'PASSWORD123', 'qwertyuiop', '1234567890'])(
    'refuses the breached password %s, whatever its case',
    (password) => {
      expect(passwordProblem(password, 'ali@myshop.com')).toMatch(/too common/);
    },
  );

  it('refuses a password containing the email name', () => {
    expect(passwordProblem('Sara.Khan-2026!', 'sara.khan@example.com')).toMatch(
      /email/,
    );
  });

  it('refuses passwords under 10 characters', () => {
    expect(passwordProblem('Xy7#kq9!z', 'ali@myshop.com')).toMatch(/10 to 128/);
  });

  it('ignores very short email names', () => {
    expect(passwordProblem('ci-password-123', 'ci@example.com')).toBeNull();
  });
});
