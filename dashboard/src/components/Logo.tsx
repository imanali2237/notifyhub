export function Logo({ className = '' }: { className?: string }) {
  return (
    <span className={`flex items-center gap-2 font-semibold ${className}`}>
      <svg viewBox="0 0 32 32" className="size-7" aria-hidden="true">
        <rect width="32" height="32" rx="8" fill="#4f46e5" />
        <path
          d="M16 7a6 6 0 0 0-6 6v4l-2 3v1h16v-1l-2-3v-4a6 6 0 0 0-6-6Zm-2.5 15a2.5 2.5 0 0 0 5 0Z"
          fill="#fff"
        />
      </svg>
      NotifyHub
    </span>
  );
}
