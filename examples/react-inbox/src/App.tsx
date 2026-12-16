import { useEffect, useState } from 'react';
import {
  Bell,
  NotifyHubProvider,
  useNotifications,
  type Theme,
} from '@notifyhubjs/react';

// Your backend creates the token with its API key (see server.mjs).
const getToken = () => fetch('/api/inbox-token').then((r) => r.json());

export function App() {
  const [notifyhubUrl, setNotifyhubUrl] = useState<string>();
  const [theme, setTheme] = useState<Theme>('auto');
  const [lastClicked, setLastClicked] = useState<string>();

  useEffect(() => {
    fetch('/api/config')
      .then((r) => r.json())
      .then((c: { notifyhubUrl: string }) => setNotifyhubUrl(c.notifyhubUrl));
  }, []);

  if (!notifyhubUrl) return <p className="page">Starting…</p>;

  return (
    <NotifyHubProvider baseUrl={notifyhubUrl} getToken={getToken} theme={theme}>
      <header className="topbar" data-theme={theme}>
        <strong>My Shop</strong>
        <nav>
          <select
            aria-label="Theme"
            value={theme}
            onChange={(e) => setTheme(e.target.value as Theme)}
          >
            <option value="auto">Auto theme</option>
            <option value="light">Light</option>
            <option value="dark">Dark</option>
          </select>
          {/* In a real app: (m) => m.actionUrl && navigate(m.actionUrl) */}
          <Bell
            onNotificationClick={(m) => setLastClicked(m.actionUrl ?? m.body)}
          />
        </nav>
      </header>
      <main className="page">
        <h1>NotifyHub React inbox</h1>
        <p>
          Press the button: your backend sends an in-app notification, and the
          bell's badge goes up live. Open the bell and click a message to mark
          it read.
        </p>
        <SendButton />
        <Status />
        {lastClicked && (
          <p>
            Clicked a notification that links to <code>{lastClicked}</code>
          </p>
        )}
      </main>
    </NotifyHubProvider>
  );
}

function SendButton() {
  const [sending, setSending] = useState(false);
  const send = async () => {
    setSending(true);
    await fetch('/api/send-test', { method: 'POST' }).finally(() =>
      setSending(false),
    );
  };
  return (
    <button className="primary" onClick={send} disabled={sending}>
      {sending ? 'Sending…' : 'Send me a test notification'}
    </button>
  );
}

function Status() {
  const { connected, unreadCount, error } = useNotifications();
  return (
    <p className="status">
      {connected ? '🟢 Live' : '⚪ Connecting…'} · {unreadCount} unread
      {error && <> · ⚠️ {error.message}</>}
    </p>
  );
}
