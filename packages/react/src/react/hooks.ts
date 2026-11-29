import { useCallback, useSyncExternalStore } from 'react';
import type { InboxMessage, InboxState } from '../core/types.js';
import { useNotifyHubContext } from './context.js';

const IDLE: InboxState = {
  status: 'idle',
  messages: [],
  unreadCount: 0,
  hasMore: false,
  loadingMore: false,
  error: null,
  connected: false,
};
const noopSubscribe = () => () => {};
const getIdle = () => IDLE;

export interface UseNotificationsResult extends InboxState {
  /** Loads older messages (when `hasMore`). */
  loadMore(): Promise<void>;
  markRead(id: string): Promise<void>;
  markAllRead(): Promise<void>;
  /** Loads the newest page again, e.g. after an error. */
  reload(): Promise<void>;
}

/** The inbox's messages, state and actions, for building your own UI. */
export function useNotifications(): UseNotificationsResult {
  const { client } = useNotifyHubContext('useNotifications');
  const state = useSyncExternalStore(
    client?.subscribe ?? noopSubscribe,
    client?.getState ?? getIdle,
    getIdle,
  );

  const loadMore = useCallback(
    () => client?.loadMore() ?? Promise.resolve(),
    [client],
  );
  const markRead = useCallback(
    (id: string) => client?.markRead(id) ?? Promise.resolve(),
    [client],
  );
  const markAllRead = useCallback(
    () => client?.markAllRead() ?? Promise.resolve(),
    [client],
  );
  const reload = useCallback(
    () => client?.reload() ?? Promise.resolve(),
    [client],
  );

  return { ...state, loadMore, markRead, markAllRead, reload };
}

/** Just the unread count, e.g. for your own badge. Re-renders only when it changes. */
export function useUnreadCount(): number {
  const { client } = useNotifyHubContext('useUnreadCount');
  return useSyncExternalStore(
    client?.subscribe ?? noopSubscribe,
    () => client?.getState().unreadCount ?? 0,
    () => 0,
  );
}

export type { InboxMessage };
