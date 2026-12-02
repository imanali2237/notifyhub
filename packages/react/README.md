# notifyhub-react

A live notification inbox for React apps, powered by
[NotifyHub](https://github.com/imanali2237/notifyhub), the open-source,
self-hosted notification platform.

- `<Bell />`: a bell with an unread badge that opens the inbox
- `<Inbox />`: the list on its own, to place anywhere
- `useNotifications()` and `useUnreadCount()`: build your own UI
- Live over WebSocket: new messages and read state sync across tabs
- Looks good out of the box, light and dark, themeable with CSS variables
- Keyboard and screen-reader friendly
- Tokens refresh on their own; reconnects after network loss

```bash
npm install notifyhub-react
```

React 18 or 19. Works with Vite, Next.js (App Router and Pages), Remix and
any other React setup.

## How it fits together

The browser never sees your API key. Your **backend** exchanges it for a
short-lived **subscriber token** that opens one user's inbox only:

```
browser ──GET /api/inbox-token──► your backend ──inbox.createToken(user.id)──► NotifyHub
browser ◄──────── token ─────────┘
browser ──────────── REST + WebSocket with the token ─────────────────────────► NotifyHub
```

### 1. Your backend: a token endpoint

With the [Node SDK](../node/README.md) (`npm install notifyhub`):

```ts
import { NotifyHub } from 'notifyhub';

const nh = new NotifyHub({ apiKey: process.env.NOTIFYHUB_API_KEY!, baseUrl: 'https://notify.example.com' });

app.get('/api/inbox-token', requireLogin, async (req, res) => {
  res.json(await nh.inbox.createToken(req.user.id)); // { token, subscriberId, expiresAt }
});
```

Use your **logged-in user's id**, the same `to.subscriberId` you send
notifications to.

### 2. Your React app: the provider and the bell

```tsx
import { Bell, NotifyHubProvider } from 'notifyhub-react';

const getToken = () => fetch('/api/inbox-token').then((r) => r.json());

export function Header({ user }) {
  return (
    <NotifyHubProvider key={user.id} baseUrl="https://notify.example.com" getToken={getToken}>
      <nav>
        <Logo />
        <Bell />
      </nav>
    </NotifyHubProvider>
  );
}
```

That's it. Send a message from your backend and the badge goes up live:

```ts
await nh.inApp.send({ to: { subscriberId: user.id }, title: 'Order shipped', body: 'Arrives tomorrow', actionUrl: '/orders/A42' });
```

`key={user.id}` starts a fresh inbox when a different user logs in.
`CORS_ORIGINS` on your NotifyHub server must allow your app's address.

## `<NotifyHubProvider>`

| Prop | Default | |
|---|---|---|
| `baseUrl` | required | Your NotifyHub server |
| `getToken` | required | `() => Promise<token>` from your backend. May return the token string, `{ token, expiresAt }` (what `createToken` returns) or that object as JSON text. Called again a minute before the token expires and whenever the server refuses it |
| `theme` | `'auto'` | `'auto'` follows the OS, or `'light'` / `'dark'` |
| `pageSize` | `20` | Messages per page (max 100) |
| `injectStyles` | `true` | Adds the default styles to the page. Set `false` to style it all yourself, or under a strict Content-Security-Policy (then include the exported `styles` string in your own stylesheet) |

## `<Bell />`

```tsx
<Bell
  label="Notifications"              // accessible name (the unread count is added)
  placement="bottom-end"             // or "bottom-start"
  onNotificationClick={(m) => m.actionUrl && navigate(m.actionUrl)}
  icon={<MyIcon />}                  // replaces the bell icon
/>
```

Clicking a message marks it read. With `onNotificationClick`, you decide what
happens next (use your router so the page doesn't reload). Without it, a
message with an `actionUrl` opens that link. Only `/paths` in your app and
`http(s)` URLs are ever opened (never `javascript:`, and never a "path" like
`//evil.com` that browsers treat as another site).

Also accepts every `<Inbox />` prop below.

## `<Inbox />`

The same list without the bell, e.g. for a full notifications page:

```tsx
<Inbox
  title="Notifications"
  emptyText="You're all caught up"
  onNotificationClick={(m) => router.push(m.actionUrl ?? '/notifications')}
  locale="en"                         // for "5 minutes ago"; defaults to the browser's
/>
```

It shows a loading state, an error with **Try again**, an empty state,
unread dots, relative times, **Mark all as read** and **Load more**.

## Hooks: build your own UI

```tsx
import { useNotifications, useUnreadCount } from 'notifyhub-react';

function MyBadge() {
  const unread = useUnreadCount();
  return unread > 0 ? <span className="badge">{unread}</span> : null;
}

function MyList() {
  const { messages, status, hasMore, loadMore, markRead, markAllRead, connected, error } =
    useNotifications();

  if (status === 'loading') return <Spinner />;
  return (
    <ul>
      {messages.map((m) => (
        <li key={m.id} onClick={() => markRead(m.id)} style={{ fontWeight: m.read ? 400 : 700 }}>
          {m.title} {m.body}
        </li>
      ))}
    </ul>
  );
}
```

Each message: `{ id, title, body, actionUrl, read, readAt, createdAt }`.
Render `body` and `title` as **text**, never as HTML.

## Theming

Every color and size is a CSS variable on `.nh-root`. Override any of them:

```css
.nh-root {
  --nh-accent: #0ea5e9;      /* unread dot, links */
  --nh-badge-bg: #0ea5e9;
  --nh-radius: 8px;
  --nh-width: 420px;
  --nh-font: 'Inter', sans-serif;
}
.nh-root[data-nh-theme='dark'] {
  --nh-bg: #0b1120;
}
```

All variables: `--nh-bg`, `--nh-fg`, `--nh-muted`, `--nh-border`,
`--nh-hover`, `--nh-unread-bg`, `--nh-accent`, `--nh-focus`, `--nh-badge-bg`,
`--nh-badge-fg`, `--nh-shadow`, `--nh-radius`, `--nh-font`, `--nh-width`,
`--nh-max-height`, `--nh-bell-size`.

The built-in rules use `:where()`, so your own selectors (`.nh-item`,
`.nh-badge`, `.nh-title`…) always win without `!important`. Add a
`className` to `<Bell />` or `<Inbox />` to scope your changes.

## Accessibility

- The bell is a real button; its name includes the unread count ("Notifications, 3 unread")
- The inbox opens as a labelled dialog and gets focus; **Escape** closes it and returns focus to the bell
- Messages are buttons, reachable with **Tab**; unread ones are announced as "Unread"
- New unread counts are announced politely to screen readers
- Visible focus rings; colors meet contrast guidelines in both themes

## Reliability

- **Token refresh**: a new token is fetched a minute before the old one
  expires, and again whenever the API or WebSocket refuses it (`401`)
- **Reconnects**: after a network loss Socket.IO reconnects on its own;
  after a refused connection it retries with a fresh token (1 s, 2 s, 5 s… up to 30 s)
- **Catch-up**: after every reconnect the newest messages are loaded again,
  so nothing sent while offline is missed
- **Instant UI**: marking read updates the screen at once and is undone if
  the server refuses
- **Multiple tabs**: reading in one tab updates the badge in the others

## Without React

The framework-agnostic core is exported too:

```ts
import { InboxClient } from 'notifyhub-react';

const inbox = new InboxClient({ baseUrl: 'https://notify.example.com', getToken });
inbox.subscribe(() => render(inbox.getState())); // { messages, unreadCount, status, connected, ... }
inbox.start();
// inbox.markRead(id), inbox.markAllRead(), inbox.loadMore(), inbox.stop()
```

## Example

[`examples/react-inbox`](../../examples/react-inbox) is a complete Vite app
with a backend that creates tokens and sends test notifications.

## Development

```bash
cd packages/react
npm install
npm test                # hooks + components (jsdom)
npm run typecheck
npm run build           # dist/: ESM, CommonJS and types

# Real components + WebSockets against a running server:
NOTIFYHUB_URL=http://localhost:3000 NOTIFYHUB_API_KEY=nh_test_... npm run test:integration
```

## License

[MIT](LICENSE)
