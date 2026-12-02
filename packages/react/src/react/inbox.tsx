import {
  forwardRef,
  memo,
  useCallback,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import type { InboxMessage } from '../core/types.js';
import { isSafeActionUrl } from '../core/url.js';
import { classNames } from './class-names.js';
import { useNotifyHubContext } from './context.js';
import { useNotifications } from './hooks.js';
import { formatRelativeTime } from './relative-time.js';

export interface InboxProps {
  /** Heading above the list. Default "Notifications". */
  title?: ReactNode;
  /** Shown when there are no messages. Default "You're all caught up". */
  emptyText?: ReactNode;
  /**
   * Called when a message is clicked (after it's marked read). Use it to
   * navigate with your router: `(m) => m.actionUrl && navigate(m.actionUrl)`.
   * Without it, a message with an actionUrl opens that link.
   */
  onNotificationClick?: (message: InboxMessage) => void;
  /** Language for relative times ("5 minutes ago"). Defaults to the browser's. */
  locale?: string;
  className?: string;
}

/** Re-renders every minute so relative times stay current. */
function useNow(intervalMs = 60_000): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), intervalMs);
    return () => clearInterval(id);
  }, [intervalMs]);
  return now;
}

interface InboxItemProps {
  message: InboxMessage;
  now: number;
  locale: string | undefined;
  onOpen: (message: InboxMessage) => void;
}

/**
 * One message. Memoised: it re-renders only when its own message changes (or
 * the minute ticks), not on every inbox update such as a new unread count.
 */
const InboxItem = memo(function InboxItem({
  message,
  now,
  locale,
  onOpen,
}: InboxItemProps) {
  return (
    <li>
      <button
        type="button"
        className="nh-item"
        data-unread={String(!message.read)}
        onClick={() => onOpen(message)}
      >
        <span className="nh-dot" aria-hidden="true" />
        <span className="nh-item-content">
          {!message.read && <span className="nh-sr-only">Unread: </span>}
          {message.title && (
            <span className="nh-item-title">{message.title}</span>
          )}
          <span className="nh-item-body">{message.body}</span>
          <time
            className="nh-time"
            dateTime={message.createdAt}
            title={new Date(message.createdAt).toLocaleString(locale)}
          >
            {formatRelativeTime(message.createdAt, now, locale)}
          </time>
        </span>
      </button>
    </li>
  );
});

/** The notification list: header with "Mark all as read", messages, load more. */
export const Inbox = forwardRef<HTMLElement, InboxProps>(function Inbox(
  {
    title = 'Notifications',
    emptyText = "You're all caught up",
    onNotificationClick,
    locale,
    className,
  },
  ref,
) {
  const { theme } = useNotifyHubContext('<Inbox />');
  const inbox = useNotifications();
  const now = useNow();

  // The click handler is often an inline arrow that changes every render;
  // read the latest one through a ref so `open` (and every item) stays stable.
  const onClickRef = useRef(onNotificationClick);
  onClickRef.current = onNotificationClick;
  const { markRead } = inbox;
  const open = useCallback(
    (message: InboxMessage) => {
      if (!message.read) void markRead(message.id);
      if (onClickRef.current) onClickRef.current(message);
      else if (isSafeActionUrl(message.actionUrl))
        window.location.assign(message.actionUrl);
    },
    [markRead],
  );

  const showError =
    inbox.status === 'error' || (inbox.error && inbox.messages.length === 0);

  return (
    <section
      ref={ref}
      className={classNames('nh-root', 'nh-inbox', className)}
      data-nh-theme={theme}
      aria-label={typeof title === 'string' ? title : 'Notifications'}
      tabIndex={-1}
    >
      <header className="nh-header">
        <h2 className="nh-title">{title}</h2>
        <button
          type="button"
          className="nh-link"
          onClick={() => void inbox.markAllRead()}
          disabled={inbox.unreadCount === 0}
        >
          Mark all as read
        </button>
      </header>

      {(inbox.status === 'idle' || inbox.status === 'loading') && (
        <p className="nh-state" role="status">
          Loading…
        </p>
      )}

      {showError && (
        <p className="nh-state" role="alert">
          Couldn't load notifications.{' '}
          <button
            type="button"
            className="nh-link"
            onClick={() => void inbox.reload()}
          >
            Try again
          </button>
        </p>
      )}

      {inbox.status === 'ready' && inbox.messages.length === 0 && (
        <p className="nh-state">{emptyText}</p>
      )}

      {inbox.messages.length > 0 && (
        <ul className="nh-list" role="list">
          {inbox.messages.map((message) => (
            <InboxItem
              key={message.id}
              message={message}
              now={now}
              locale={locale}
              onOpen={open}
            />
          ))}
        </ul>
      )}

      {inbox.hasMore && (
        <button
          type="button"
          className="nh-more"
          onClick={() => void inbox.loadMore()}
          disabled={inbox.loadingMore}
        >
          {inbox.loadingMore ? 'Loading…' : 'Load more'}
        </button>
      )}
    </section>
  );
});
