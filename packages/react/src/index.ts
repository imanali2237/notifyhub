// React
export {
  NotifyHubProvider,
  type NotifyHubProviderProps,
} from './react/provider.js';
export { Bell, type BellProps } from './react/bell.js';
export { Inbox, type InboxProps } from './react/inbox.js';
export {
  useNotifications,
  useUnreadCount,
  type UseNotificationsResult,
} from './react/hooks.js';
export type { Theme } from './react/context.js';
export { styles } from './react/styles.js';
export { formatRelativeTime } from './react/relative-time.js';

// Framework-agnostic core (use it without React)
export { InboxClient, InboxApiError } from './core/inbox-client.js';
export { isSafeActionUrl } from './core/url.js';
export type {
  GetToken,
  InboxClientOptions,
  InboxMessage,
  InboxState,
  TokenResult,
} from './core/types.js';
