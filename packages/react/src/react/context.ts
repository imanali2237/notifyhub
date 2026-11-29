import { createContext, useContext } from 'react';
import type { InboxClient } from '../core/inbox-client.js';

export type Theme = 'light' | 'dark' | 'auto';

export interface NotifyHubContextValue {
  /** Null until the provider has mounted (and on the server). */
  client: InboxClient | null;
  theme: Theme;
}

export const NotifyHubContext = createContext<NotifyHubContextValue | null>(
  null,
);

export function useNotifyHubContext(hook: string): NotifyHubContextValue {
  const value = useContext(NotifyHubContext);
  if (!value)
    throw new Error(`${hook} must be used inside <NotifyHubProvider>`);
  return value;
}
