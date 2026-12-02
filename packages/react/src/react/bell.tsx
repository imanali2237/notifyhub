import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import type { InboxMessage } from '../core/types.js';
import { isSafeActionUrl } from '../core/url.js';
import { classNames } from './class-names.js';
import { useNotifyHubContext } from './context.js';
import { useUnreadCount } from './hooks.js';
import { Inbox, type InboxProps } from './inbox.js';

export interface BellProps extends Omit<InboxProps, 'className'> {
  /** Accessible name of the button. Default "Notifications". */
  label?: string;
  /** Where the inbox opens relative to the bell. Default `bottom-end` (right-aligned). */
  placement?: 'bottom-end' | 'bottom-start';
  /** Replaces the bell icon. */
  icon?: ReactNode;
  className?: string;
}

function BellIcon() {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
    >
      <path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9" />
      <path d="M10.3 21a1.94 1.94 0 0 0 3.4 0" />
    </svg>
  );
}

/**
 * A bell button with the unread count; it opens <Inbox /> in a popover.
 * Escape or a click outside closes it, and focus returns to the bell.
 */
export function Bell({
  label = 'Notifications',
  placement = 'bottom-end',
  icon,
  className,
  onNotificationClick,
  ...inboxProps
}: BellProps) {
  const { theme } = useNotifyHubContext('<Bell />');
  const unread = useUnreadCount();
  const [open, setOpen] = useState(false);
  const wrapperRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const inboxRef = useRef<HTMLElement>(null);
  const popoverId = useId();

  const close = (returnFocus: boolean) => {
    setOpen(false);
    if (returnFocus) buttonRef.current?.focus();
  };

  useEffect(() => {
    if (!open) return;
    inboxRef.current?.focus();
    const onPointerDown = (e: PointerEvent | MouseEvent) => {
      if (!wrapperRef.current?.contains(e.target as Node)) setOpen(false);
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        close(true);
      }
    };
    document.addEventListener('mousedown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [open]);

  // A click that leads somewhere closes the popover; one without a link keeps it open.
  const handleClick = (message: InboxMessage) => {
    if (onNotificationClick) {
      close(false);
      onNotificationClick(message);
    } else if (isSafeActionUrl(message.actionUrl)) {
      close(false);
      window.location.assign(message.actionUrl);
    }
  };

  const badge = unread > 99 ? '99+' : String(unread);
  const accessibleName = unread > 0 ? `${label}, ${unread} unread` : label;

  return (
    <div
      ref={wrapperRef}
      className={classNames('nh-root', 'nh-bell-wrapper', className)}
      data-nh-theme={theme}
    >
      <button
        ref={buttonRef}
        type="button"
        className="nh-bell"
        aria-label={accessibleName}
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-controls={open ? popoverId : undefined}
        onClick={() => setOpen((v) => !v)}
      >
        {icon ?? <BellIcon />}
        {unread > 0 && (
          <span className="nh-badge" aria-hidden="true">
            {badge}
          </span>
        )}
      </button>
      <span className="nh-sr-only" aria-live="polite">
        {unread > 0 ? `${unread} unread notifications` : ''}
      </span>
      {open && (
        <div
          id={popoverId}
          className="nh-popover"
          role="dialog"
          aria-label={label}
          data-placement={placement}
        >
          <Inbox
            ref={inboxRef}
            {...inboxProps}
            onNotificationClick={handleClick}
          />
        </div>
      )}
    </div>
  );
}
