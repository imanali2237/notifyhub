import { passwordStrength, PASSWORD_MIN_LENGTH } from '../lib/password';

const LEVELS = {
  tooShort: {
    label: `At least ${PASSWORD_MIN_LENGTH} characters`,
    bars: 0,
    color: 'bg-slate-300',
  },
  fair: { label: 'Fair: longer is stronger', bars: 1, color: 'bg-amber-500' },
  good: { label: 'Good', bars: 2, color: 'bg-lime-500' },
  strong: { label: 'Strong', bars: 3, color: 'bg-emerald-600' },
} as const;

/** A three-bar hint under a new-password field. */
export function PasswordStrength({ password }: { password: string }) {
  const level = LEVELS[passwordStrength(password)];
  return (
    <div className="mt-1.5" aria-live="polite">
      <div className="flex gap-1" aria-hidden="true">
        {[1, 2, 3].map((bar) => (
          <div
            key={bar}
            className={`h-1 flex-1 rounded-full ${bar <= level.bars ? level.color : 'bg-slate-200'}`}
          />
        ))}
      </div>
      <p className="mt-1 text-xs text-slate-500">{level.label}</p>
    </div>
  );
}
