import type { ButtonHTMLAttributes } from 'react';

const VARIANTS = {
  primary:
    'bg-indigo-600 text-white hover:bg-indigo-500 focus-visible:outline-indigo-600 disabled:bg-indigo-400',
  secondary:
    'bg-white text-slate-900 ring-1 ring-inset ring-slate-300 hover:bg-slate-50 disabled:text-slate-400',
  link: 'text-indigo-600 hover:text-indigo-500 disabled:text-slate-400',
} as const;

interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: keyof typeof VARIANTS;
  /** Disables the button and shows this text while an action runs. */
  loadingText?: string;
  loading?: boolean;
}

export function Button({
  variant = 'primary',
  loading = false,
  loadingText,
  className = '',
  disabled,
  children,
  type = 'button',
  ...props
}: ButtonProps) {
  const base =
    variant === 'link'
      ? 'text-sm font-medium'
      : 'rounded-md px-3 py-2 text-sm font-semibold shadow-xs focus-visible:outline-2 focus-visible:outline-offset-2';
  return (
    <button
      type={type}
      disabled={disabled || loading}
      className={`${base} ${VARIANTS[variant]} cursor-pointer disabled:cursor-not-allowed ${className}`}
      {...props}
    >
      {loading && loadingText ? loadingText : children}
    </button>
  );
}
