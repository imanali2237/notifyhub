export function Spinner({ fullScreen = false }: { fullScreen?: boolean }) {
  const spinner = (
    <div
      role="status"
      aria-label="Loading"
      className="size-6 animate-spin rounded-full border-2 border-slate-300 border-t-indigo-600"
    />
  );
  if (!fullScreen) return spinner;
  return (
    <div className="flex min-h-screen items-center justify-center">
      {spinner}
    </div>
  );
}
