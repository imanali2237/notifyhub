# Sending notifications

How your application talks to NotifyHub. Interactive docs with every field are
also served by your installation at **`/docs`** (Swagger).

> **Using Node.js?** The [`@notifyhubjs/node`](../packages/node/README.md) client wraps
> every endpoint below with types, typed errors and safe automatic retries:
> `await nh.email.send({ to, subject, html })`. This page describes the HTTP
> API underneath, for any language.

- [Authentication](#authentication)
- [Send an email](#send-an-email--post-v1emailsend)
- [Send an in-app message](#send-an-in-app-message--post-v1in-appsend)
- [Send on several channels](#send-on-several-channels--post-v1eventstrigger)
- [The recipient (`to`)](#the-recipient-to)
- [Templates](#templates)
- [Idempotency: safe retries](#idempotency-safe-retries)
- [Responses](#responses)
- [Tracking delivery](#tracking-delivery--get-v1notificationsid)
- [Errors](#errors)
- [All endpoints](#all-endpoints)

---

## Authentication

Every sending endpoint needs an **API key** in the `x-api-key` header:

```http
x-api-key: nh_live_PQPKEqWDylmPxfyIpkIyodr8IFRt74w1
```

Create keys with your account (see [Getting started](getting-started.md#6-create-an-api-key)).
Keep them on your **server** — never in a browser or mobile app, where anyone
could read them. (Browsers use a short-lived [subscriber token](in-app-inbox.md#3-give-the-browser-a-token)
instead.) A key only sees its own tenant's notifications.

Check which tenant a key belongs to:

```bash
curl http://localhost:3000/v1/api-keys/current -H "x-api-key: nh_live_..."
# → { "tenantId": "...", "tenantName": "My Company", "apiKeyId": "...", "environment": "live" }
```

---

## Send an email — `POST /v1/email/send`

The simplest way when you only need email.

```json
{
  "event": "order-shipped",
  "to": { "subscriberId": "user_123", "email": "sara@example.com", "name": "Sara" },
  "payload": { "orderId": "A42", "eta": "Tomorrow" },
  "subject": "Order {{orderId}} shipped",
  "html": "<h2>Hi {{subscriber.name}}</h2><p>Order <b>{{orderId}}</b> arrives {{eta}}.</p>",
  "text": "Hi {{subscriber.name}}, order {{orderId}} arrives {{eta}}.",
  "idempotencyKey": "order-A42-shipped"
}
```

| Field | Required | Rules |
|---|---|---|
| `to` | yes | See [the recipient](#the-recipient-to). `to.email` is required here |
| `subject` | yes | 1–998 characters, may use `{{placeholders}}` |
| `html` | one of `html` / `text` | Up to 500,000 characters. Inserted values are HTML-escaped |
| `text` | one of `html` / `text` | Up to 100,000 characters. Plain-text version for clients that don't show HTML |
| `payload` | no | Object with the values for your `{{placeholders}}` |
| `event` | no | What happened in your app (shown in logs and on the notification). Lowercase letters/digits separated by `-` `_` `.`, max 100. Default `email.send` |
| `idempotencyKey` | no | 1–255 characters. See [idempotency](#idempotency-safe-retries) |

Minimal example:

```bash
curl -X POST http://localhost:3000/v1/email/send \
  -H "x-api-key: nh_live_..." -H "Content-Type: application/json" \
  -d '{"to":{"subscriberId":"u1","email":"sara@example.com"},"subject":"Welcome!","text":"Thanks for signing up."}'
```

---

## Send an in-app message — `POST /v1/in-app/send`

Puts a message in the user's inbox inside your app, delivered live over a
WebSocket. Only `to.subscriberId` is needed.

```json
{
  "to": { "subscriberId": "user_123", "name": "Sara" },
  "payload": { "orderId": "A42" },
  "title": "Order {{orderId}} shipped",
  "body": "Hi {{subscriber.name}}, your order is on its way.",
  "actionUrl": "/orders/{{orderId}}"
}
```

| Field | Required | Rules |
|---|---|---|
| `body` | yes | 1–5,000 characters |
| `title` | no | Up to 200 characters |
| `actionUrl` | no | Starts with `/` or `http(s)://host`, written literally |
| `payload`, `event`, `idempotencyKey` | no | Same as for email. `event` defaults to `in_app.send` |

How your users see these messages (tokens, inbox API, WebSocket):
[In-app inbox](in-app-inbox.md).

---

## Send on several channels — `POST /v1/events/trigger`

One request, one notification **per channel**. The two channels are `email`
and `in_app` (NotifyHub supports only these two).

```json
{
  "event": "order-shipped",
  "to": { "subscriberId": "user_123", "email": "sara@example.com", "name": "Sara" },
  "payload": { "orderId": "A42" },
  "channels": {
    "email": {
      "subject": "Order {{orderId}} shipped",
      "html": "<p>Hi {{subscriber.name}}, order <b>{{orderId}}</b> shipped.</p>"
    },
    "in_app": {
      "title": "Order {{orderId}} shipped",
      "body": "It arrives tomorrow.",
      "actionUrl": "/orders/{{orderId}}"
    }
  },
  "idempotencyKey": "order-A42-shipped"
}
```

| Field | Required | Rules |
|---|---|---|
| `event` | **yes** | Same format as above |
| `to` | yes | Must contain the address each requested channel needs |
| `channels` | yes | At least one channel. `channels.email` takes `subject`, `html`, `text` (same rules as `/v1/email/send`); `channels.in_app` takes `title`, `body`, `actionUrl` (same rules as `/v1/in-app/send`) |
| `payload`, `idempotencyKey` | no | Same as above |

Both endpoints go through the exact same pipeline (validation, idempotency,
queue, worker, providers) — pick whichever shape you prefer.

---

## The recipient (`to`)

| Field | Required | Rules |
|---|---|---|
| `subscriberId` | yes | **Your** app's id for this person (1–200 characters). The in-app inbox is addressed by it |
| `email` | for email | Valid email; trimmed and lowercased |
| `name` | no | Max 200 characters; available as `{{subscriber.name}}` |

---

## Templates

`subject`, `html` and `text` are [Handlebars](https://handlebarsjs.com/guide/)
templates.

| Placeholder | Comes from |
|---|---|
| `{{orderId}}`, `{{eta}}`, `{{anything}}` | `payload` |
| `{{customer.address.city}}` | nested objects in `payload` |
| `{{subscriber.name}}`, `{{subscriber.email}}`, `{{subscriber.subscriberId}}` | `to` |

```handlebars
{{#if coupon}}Use code {{coupon}} for 10% off.{{/if}}
{{#each items}}<li>{{this.name}} × {{this.qty}}</li>{{/each}}
```

- **In `html`, inserted values are HTML-escaped**: a payload value
  `<script>alert(1)</script>` is shown as text, never run. Use `{{{triple}}}`
  only for HTML you trust completely.
- `subject` and `text` are not escaped (they aren't HTML).
- A missing value renders as an empty string.
- A **syntax error** (e.g. `Hi {{name`) is rejected immediately with `400`.
- Don't name a payload key `subscriber` — it's reserved for the recipient.
- Limits per field, so one template can't stall the worker: `{{#each}}` may
  loop at most **10,000** times in total (nested loops multiply), and the
  rendered text may be at most **1,000,000** characters. Over a limit, the
  notification fails with a `Template error`.

---

## Idempotency: safe retries

Networks fail. If your request times out you don't know whether NotifyHub got
it — retrying could send the email twice. An **idempotency key** prevents that:

- Send a key that identifies the *event*, e.g. `order-A42-shipped`.
- If the same key arrives again within **24 hours**
  (`IDEMPOTENCY_TTL_SECONDS`), nothing is sent again; you get `200` with
  `"status": "duplicate"` and the **original** notification ids.
- Keys are per tenant and shared by both sending endpoints.
- If NotifyHub answers `503`, nothing was saved — retrying with the same key is safe.

---

## Responses

**`202 Accepted`** — saved and queued; it will be sent in the background:

```json
{
  "status": "queued",
  "transactionId": "fe568927-5d47-4346-99c6-d05e81badd55",
  "notifications": [
    { "channel": "email", "notificationId": "6af1908f023f5798b0e7849f" }
  ]
}
```

**`200 OK`** — duplicate idempotency key, nothing re-sent:

```json
{ "status": "duplicate", "transactionId": "fe568927-...", "notifications": [ ... ] }
```

`202` means *accepted*, not *delivered*. Delivery happens a moment later in
the worker; [track it](#tracking-delivery--get-v1notificationsid) with the
`notificationId`. `transactionId` groups the notifications of one request.

---

## Tracking delivery — `GET /v1/notifications/:id`

```bash
curl http://localhost:3000/v1/notifications/6af1908f023f5798b0e7849f -H "x-api-key: nh_live_..."
```

```json
{
  "id": "6af1908f023f5798b0e7849f",
  "transactionId": "fe568927-...",
  "environment": "live",
  "event": "order-shipped",
  "channel": "email",
  "recipient": { "subscriberId": "user_123", "email": "sara@example.com", "name": "Sara" },
  "payload": { "orderId": "A42" },
  "content": { "subject": "Order {{orderId}} shipped", "html": "..." },
  "rendered": { "subject": "Order A42 shipped", "html": "..." },
  "status": "sent",
  "attempts": 1,
  "provider": "smtp",
  "providerMessageId": "<b8933...@notifyhub.local>",
  "events": [
    { "status": "queued", "at": "..." },
    { "status": "processing", "at": "..." },
    { "status": "sent", "at": "...", "meta": { "provider": "smtp", "providerMessageId": "<b8933...@notifyhub.local>" } }
  ],
  "createdAt": "...",
  "updatedAt": "..."
}
```

| `status` | Meaning |
|---|---|
| `queued` | Accepted, waiting for the worker |
| `processing` | The worker is sending it now |
| `retrying` | All providers failed temporarily; it will be tried again (see `lastError`) |
| `sent` | A provider accepted it — `provider` says which one |
| `failed` | Gave up: permanent error, or out of attempts. `lastError` says why |

```
queued → processing → sent
                   ↘ retrying → processing → ... → failed
```

Notifications are kept for **30 days**, then deleted automatically.

---

## Errors

Errors have this shape:

```json
{ "statusCode": 400, "error": "Bad Request", "message": "to.email is required for the email channel" }
```

(`message` can also be a list, one entry per invalid field.)

| Code | When | What to do |
|---|---|---|
| `400` | Invalid body; unknown field; missing `to.email`; no `html`/`text`; empty in-app `body`; bad `actionUrl`; template syntax error; **channel not enabled** on this server | Fix the request (or the server's [providers](email-providers.md)). Don't retry unchanged |
| `401` | Missing, invalid or revoked API key | Check the `x-api-key` header |
| `404` | Notification not found, or it belongs to another tenant | Check the id and the key |
| `429` | Too many requests for this API key: `RATE_LIMIT_SEND` (default 12,000 per minute, shared by all three sending endpoints) or `RATE_LIMIT_INBOX_TOKENS`. Nothing was saved | Wait the number of seconds in the `Retry-After` header, then retry with the same `idempotencyKey` |
| `503` | Redis / queue temporarily unavailable — nothing was saved | Retry with backoff, using the same `idempotencyKey` |

---

## All endpoints

| Method | Path | Auth | Purpose |
|---|---|---|---|
| `GET` | `/v1/auth/config` | — | Whether signup is open, whether the server has no account yet, whether email verification is required (used by the dashboard's login page) |
| `POST` | `/v1/auth/signup` | — | Create an account + tenant (first account always, with `setupCode` in production; others only if `SIGNUP_ENABLED=true`). Password: 10+ characters, not a common one |
| `POST` | `/v1/auth/verify-email` | — | Confirm the emailed 6-digit code (`{ email, otp }`) |
| `POST` | `/v1/auth/resend-otp` | — | Send a new code |
| `POST` | `/v1/auth/login` | — | Get a JWT (`accessToken`) |
| `POST` | `/v1/auth/session` | — | Dashboard login: the JWT goes in an httpOnly cookie instead of the body |
| `POST` | `/v1/auth/logout` | JWT | End this session: the token stops working |
| `POST` | `/v1/auth/logout-all` | JWT | End every session of your account |
| `POST` | `/v1/auth/change-password` | JWT | `{ currentPassword, newPassword }`; ends every session |
| `GET` | `/v1/auth/me` | JWT | Your account |
| `POST` | `/v1/api-keys` | JWT | Create an API key (`{ name, environment: "test" \| "live" }`) — the key is shown **once** |
| `GET` | `/v1/api-keys` | JWT | List your keys (without the secret) |
| `DELETE` | `/v1/api-keys/:id` | JWT | Revoke a key |
| `GET` | `/v1/api-keys/current` | API key | Which tenant this key belongs to |
| `POST` | `/v1/email/send` | API key | Send an email |
| `POST` | `/v1/in-app/send` | API key | Send an in-app inbox message |
| `POST` | `/v1/events/trigger` | API key | Send on one or more channels |
| `POST` | `/v1/inbox/tokens` | API key | Create a subscriber token for the inbox UI |
| `GET` | `/v1/inbox/messages` | Subscriber token | The user's inbox, newest first |
| `GET` | `/v1/inbox/unread-count` | Subscriber token | Unread count for the badge |
| `POST` | `/v1/inbox/messages/:id/read` | Subscriber token | Mark one message read |
| `POST` | `/v1/inbox/read-all` | Subscriber token | Mark all read |
| WS | `/inbox` (Socket.IO) | Subscriber token | Live `notification` and `unread_count` events |
| `GET` | `/v1/notifications/:id` | API key | Status and history of a notification |
| `GET` | `/health` | — | `{ status, services: { postgres, mongo, redis } }` |

JWT = `Authorization: Bearer <accessToken>` from login.

Login, signup, verification, sending and subscriber-token routes are
[rate limited](configuration.md#rate-limiting): over the limit they answer
`429` with a `Retry-After` header. Their responses carry
`X-RateLimit-Limit`, `X-RateLimit-Remaining` and `X-RateLimit-Reset`
(seconds until the counter resets), so a busy client can slow down before
it hits the limit.
