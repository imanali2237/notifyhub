import { useEffect, useState } from 'react';

/** Copies `value` to the clipboard and says "Copied" for a moment. */
export function CopyButton({
  value,
  label = 'Copy',
}: {
  value: string;
  label?: string;
}) {
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (!copied) return;
    const timer = setTimeout(() => setCopied(false), 1500);
    return () => clearTimeout(timer);
  }, [copied]);

  return (
    <button
      type="button"
      onClick={() => {
        void navigator.clipboard?.writeText(value).then(() => setCopied(true));
      }}
      className="cursor-pointer rounded px-1.5 py-0.5 text-xs font-medium text-indigo-600 hover:bg-indigo-50"
    >
      {copied ? 'Copied' : label}
    </button>
  );
}
