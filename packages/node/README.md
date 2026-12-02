# notifyhub

Node.js client for [NotifyHub](https://github.com/imanali2237/notifyhub), the
open-source, self-hosted notification platform. Send **email** and **in-app**
notifications from your backend with one call.

- Typed requests, responses and errors
- Automatic retries (network errors, timeouts, `429`, `5xx`) that can never
  send twice: every send carries an idempotency key
- Zero dependencies: uses the built-in `fetch`
- ESM and CommonJS, Node.js 20+

```bash
npm install notifyhub
```

> **Server only.** The client uses an API key, which must never reach a
> browser. Your browser inbox uses a short-lived
> [subscriber token](#inbox-tokens-for-the-browser) instead.

## Quick start

```ts
import { NotifyHub } from 'notifyhub';

const nh = new NotifyHub({
  apiKey: process.env.NOTIFYHUB_API_KEY!, // nh_live_... or nh_test_...
  baseUrl: 'https://notify.example.com', // your NotifyHub server
});

await nh.email.send({
  to: { subscriberId: 'user_123', email: 'sara@example.com', name: 'Sara' },
  payload: { orderId: 'A42' },
  subject: 'Order {{orderId}} shipped',
  html: '<p>Hi {{subscriber.name}}, order <b>{{orderId}}</b> is on its way.</p>',
});
```

CommonJS works too: `const { NotifyHub } = require('notifyhub');`

Don't have a server yet? See [Getting started](https://github.com/imanali2237/notifyhub/blob/main/docs/getting-started.md)
to run one and create an API key.

## Sending

Every method returns `{ status, transactionId, notifications: [{ channel, notificationId }] }`.
`status` is `queued` (accepted; the worker sends it in the background) or
`duplicate` (this idempotency key was already used; nothing was re-sent).

Content fields are [Handlebars](https://handlebarsjs.com/) templates:
`{{orderId}}` comes from `payload`, `{{subscriber.name}}` and
`{{subscriber.email}}` from `to`. Values inserted into email `html` are
HTML-escaped.

### Email

```ts
await nh.email.send({
  to: { subscriberId: 'user_123', email: 'sara@example.com' }, // to.email is required
  subject: 'Welcome!',
  html: '<p>Thanks for joining.</p>', // html, text, or both
  text: 'Thanks for joining.',
});
```

### In-app message

```ts
await nh.inApp.send({
  to: { subscriberId: 'user_123' },
  title: 'Order shipped',
  body: 'Order {{orderId}} is on its way.',
  actionUrl: '/orders/{{orderId}}', // a path in your app, or an http(s) URL
  payload: { orderId: 'A42' },
});
```

Connected browsers get it instantly over the WebSocket; others see it on
their next load.

### Both channels at once

```ts
await nh.trigger({
  event: 'order-shipped', // shown in logs
  to: { subscriberId: 'user_123', email: 'sara@example.com', name: 'Sara' },
  payload: { orderId: 'A42' },
  channels: {
    email: { subject: 'Order {{orderId}} shipped', text: 'Hi {{subscriber.name}}!' },
    in_app: { title: 'Order shipped', body: 'Order {{orderId}} is on its way.' },
  },
});
```

Each channel creates its own notification.

### Idempotency

Pass your own key to make retries of a whole operation safe, for example when
your job queue re-runs a job:

```ts
await nh.email.send({ ...email, idempotencyKey: `order-${order.id}-shipped` });
```

The same key within 24 hours (the server's `IDEMPOTENCY_TTL_SECONDS`) never
sends twice. Without one, the client generates a key per call, so its own
retries are still safe.

## Tracking delivery

```ts
const { notifications } = await nh.email.send({ ... });
const n = await nh.notifications.get(notifications[0].notificationId);

n.status; // 'queued' | 'processing' | 'retrying' | 'sent' | 'failed'
n.provider; // 'smtp', 'brevo' or 'inbox'
n.events; // every status change: [{ status, at, meta }]
n.lastError; // why the last attempt failed, if it did
```

## Inbox tokens for the browser

Your inbox UI needs a token that opens **one** user's inbox. Create it on
your server when that user loads a page, and hand it to the browser:

```ts
app.get('/api/notifyhub-token', requireLogin, async (req, res) => {
  const { token, expiresAt } = await nh.inbox.createToken(req.user.id);
  res.json({ token, expiresAt });
});
```

In React, hand this endpoint to [`notifyhub-react`](https://github.com/imanali2237/notifyhub/tree/main/packages/react)'s
`getToken` and drop in `<Bell />`. Otherwise the browser uses the token as
`Authorization: Bearer <token>` for the inbox API and as `auth: { token }` on
the `/inbox` WebSocket. See the
[in-app inbox guide](https://github.com/imanali2237/notifyhub/blob/main/docs/in-app-inbox.md).

## Errors

Every error extends `NotifyHubError`, with `status` (HTTP status, if a
response arrived), `message`, `messages` (validation errors come as a list)
and `body`.

| Class | When | Retried automatically |
|---|---|---|
| `ValidationError` | `400`: invalid field, missing `to.email`, channel not enabled, template error | No: fix the request |
| `AuthError` | `401` / `403`: missing, invalid or revoked API key | No |
| `NotFoundError` | `404`: unknown notification, or another tenant's | No |
| `RateLimitError` | `429`: too many requests for this API key. `retryAfter` = seconds to wait | Yes, after `Retry-After` (if 60 s or less) |
| `ServerError` | `5xx`. `503` = the server's Redis or queue is unavailable and nothing was saved | Yes |
| `ConnectionError` | The server couldn't be reached | Yes |
| `TimeoutError` | No response within `timeoutMs` (extends `ConnectionError`) | Yes |

Redirects are never followed: the client would otherwise resend your API key
to wherever the redirect points. A `3xx` answer throws a `NotifyHubError`
(with `status`) telling you to set `baseUrl` to the server's final address,
e.g. `https://` instead of `http://`.

```ts
import { NotifyHub, RateLimitError, ValidationError } from 'notifyhub';

try {
  await nh.email.send(input);
} catch (err) {
  if (err instanceof ValidationError) console.error(err.messages);
  else if (err instanceof RateLimitError) scheduleLater(err.retryAfter);
  else throw err;
}
```

## Options

```ts
new NotifyHub({
  apiKey: '...', // required
  baseUrl: '...', // required, e.g. https://notify.example.com
  timeoutMs: 10_000, // per attempt
  maxRetries: 2, // 0 turns retries off
  fetch: customFetch, // optional, e.g. for tests or a proxy
});
```

Retries wait 0.5 s, 1 s, 2 s… (with jitter, at most 8 s), or the server's
`Retry-After`. Every method also takes per-call options as its last argument:

```ts
const controller = new AbortController();
await nh.notifications.get(id, { timeoutMs: 2_000, maxRetries: 0, signal: controller.signal });
```

## All methods

| Method | Endpoint |
|---|---|
| `nh.email.send(input)` | `POST /v1/email/send` |
| `nh.inApp.send(input)` | `POST /v1/in-app/send` |
| `nh.trigger(input)` | `POST /v1/events/trigger` |
| `nh.notifications.get(id)` | `GET /v1/notifications/:id` |
| `nh.inbox.createToken(subscriberId)` | `POST /v1/inbox/tokens` |
| `nh.apiKeys.current()` | `GET /v1/api-keys/current` |

## Development

```bash
cd packages/node
npm install
npm test               # unit tests (mocked fetch)
npm run typecheck
npm run build          # dist/: ESM, CommonJS and types

# Against a running server with email and in-app enabled:
NOTIFYHUB_URL=http://localhost:3000 NOTIFYHUB_API_KEY=nh_test_... npm run test:integration
```

## License

[MIT](LICENSE)
