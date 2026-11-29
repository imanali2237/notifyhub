import {
  useEffect,
  useInsertionEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { InboxClient } from '../core/inbox-client.js';
import type { GetToken } from '../core/types.js';
import { NotifyHubContext, type Theme } from './context.js';
import { injectStyles } from './styles.js';

export interface NotifyHubProviderProps {
  /** Your NotifyHub server, e.g. `https://notify.example.com`. */
  baseUrl: string;
  /**
   * Returns a subscriber token for the logged-in user from YOUR backend (which
   * calls `inbox.createToken(userId)` with its API key). Called again whenever
   * the token is about to expire or is refused. Never put an API key here.
   */
  getToken: GetToken;
  /** Messages per page. Default 20. */
  pageSize?: number;
  /** `auto` (default) follows the OS setting; or force `light` / `dark`. */
  theme?: Theme;
  /** Add the default styles to the page. Default true. */
  injectStyles?: boolean;
  children?: ReactNode;
}

/**
 * Connects one user's inbox and makes it available to <Bell />, <Inbox /> and
 * the hooks below it. Render it with a `key` of the user's id, so logging in as
 * someone else starts a fresh inbox:
 *
 *   <NotifyHubProvider key={user.id} baseUrl="https://notify.example.com" getToken={getToken}>
 */
export function NotifyHubProvider({
  baseUrl,
  getToken,
  pageSize,
  theme = 'auto',
  injectStyles: inject = true,
  children,
}: NotifyHubProviderProps) {
  // Inline arrow functions change every render; always call the latest one
  // without reconnecting.
  const getTokenRef = useRef(getToken);
  getTokenRef.current = getToken;

  const [client, setClient] = useState<InboxClient | null>(null);

  useInsertionEffect(() => {
    if (inject) injectStyles();
  }, [inject]);

  useEffect(() => {
    const instance = new InboxClient({
      baseUrl,
      pageSize,
      getToken: () => getTokenRef.current(),
    });
    instance.start();
    setClient(instance);
    return () => {
      instance.stop();
      setClient((current) => (current === instance ? null : current));
    };
  }, [baseUrl, pageSize]);

  const value = useMemo(() => ({ client, theme }), [client, theme]);
  return (
    <NotifyHubContext.Provider value={value}>
      {children}
    </NotifyHubContext.Provider>
  );
}
