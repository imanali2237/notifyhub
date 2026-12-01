import { useMemo, useSyncExternalStore } from 'react';
import { INITIAL_STATE } from '../core/inbox-client.js';
import type { InboxMessage, InboxState } from '../core/types.js';
import { useNotifyHubContext } from './context.js';

const noopSubscribe = () => () => {};
const getIdle = () => INITIAL_STATE;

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

  // Stable actions per client, and a result object that only changes when the
  // state does, so it is safe to use in effect dependencies.
  const actions = useMemo(() => {
    const done = () => Promise.resolve();
    return {
      loadMore: () => client?.loadMore() ?? done(),
      markRead: (id: string) => client?.markRead(id) ?? done(),
      markAllRead: () => client?.markAllRead() ?? done(),
      reload: () => client?.reload() ?? done(),
    };
  }, [client]);

  return useMemo(() => ({ ...state, ...actions }), [state, actions]);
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
