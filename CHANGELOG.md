# Changelog

All notable changes to NotifyHub are listed here. Versions follow
[Semantic Versioning](https://semver.org/). While NotifyHub is at 0.x, minor
versions (0.2, 0.3…) may contain breaking changes; they are always listed
under **Upgrading**.

The server, the Node SDK (`@notifyhubjs/node`) and the React inbox (`@notifyhubjs/react`)
are released together with the same version number.

## [Unreleased]

### Web dashboard

- **A dashboard in the browser**, served by the API at `/dashboard` (the
  server's address redirects there), built into the Docker image: create the
  admin account on a new server, sign up, verify your email with the emailed
  code, log in and out, and an overview with your account and a quick start.
  See [docs/dashboard.md](docs/dashboard.md). API keys, notification logs and
  stats come next.
- **`GET /v1/auth/config`** (public): whether signup is open, whether the
  server still needs its admin account, and whether email verification is
  required.
- **`DASHBOARD_ENABLED`** (default `true`) turns the dashboard off.

### Security

- **Setup code for the admin account:** on a production server, the first
  signup needs the code the API prints in its logs at startup (or
  `SETUP_CODE`), so nobody can claim a fresh installation before you.
- **Dashboard sessions in an httpOnly cookie** (`POST /v1/auth/session`),
  SameSite=Strict, accepted only with the `X-NotifyHub-CSRF` header.
- **Sessions can be ended on the server:** `POST /v1/auth/logout` (this
  session), `POST /v1/auth/logout-all` (every session), and
  `POST /v1/auth/change-password`, which also ends every session.
- **Stronger passwords:** new passwords need 10+ characters and are refused if
  they are among the most common breached passwords or contain the email
  address.

### Upgrading

- A database migration adds `users.token_version`; it runs automatically
  (the migrate container, or `npx prisma migrate deploy`).
- **Everyone has to log in again:** tokens issued by 0.1.1 and earlier are no
  longer accepted.
- **New passwords need 10+ characters.** Existing passwords keep working; the
  rule applies when an account is created or a password is changed. Update
  scripts that sign up with shorter passwords.
- `GET /` now redirects to `/dashboard/` instead of answering 404; set
  `DASHBOARD_ENABLED=false` to keep the old behaviour.

## [0.1.1] - 2026-12-16

Server only: the SDKs have no changes and stay at 0.1.0 on npm.

### Docker images

- **Published images:** `iman04/notifyhub` (API and worker) and
  `iman04/notifyhub-migrate` on Docker Hub, also on
  `ghcr.io/imanali2237/notifyhub[-migrate]`, for amd64 and arm64, with
  SBOM and provenance attestations. The production compose file now pulls them
  instead of building on the server (add `--build` to build from source).
- **Much smaller:** the API/worker image went from 634 MB to 337 MB (130 MB to
  72 MB to download) and the migrate image from 1.5 GB to 449 MB (397 MB to
  105 MB to download).
- **Hardened:** the images run on Google's distroless base: no shell, no package
  manager, no npm, non-root user, base images pinned by digest.

### Upgrading

- Nothing to change. If you used `nh up -d --build` before, plain
  `nh pull && nh up -d` now updates you (see [Updating](docs/self-hosting.md#8-updating)).
  Pin a version with `NOTIFYHUB_VERSION` in `.env.production`.

## [0.1.0] - 2026-12-14

The first public release.

### Server

- **Email and in-app notifications from one API call:** `POST /v1/events/trigger`
  sends to several channels at once; `POST /v1/email/send` and
  `POST /v1/in-app/send` send to one.
- **Email providers:** SMTP (Gmail, any SMTP server, Mailpit for local testing)
  and Brevo, with **automatic failover** between them (`EMAIL_PROVIDERS=brevo,smtp`).
- **Reliable delivery:** a queue per channel (BullMQ on Redis), retries with
  exponential backoff, a dead-letter queue, and idempotency keys so a repeated
  request never sends twice.
- **Delivery tracking:** `GET /v1/notifications/:id` with the status, the
  provider used and the history of every attempt.
- **Templates:** Handlebars with automatic HTML escaping, bounded so a template
  can't stall the worker.
- **In-app inbox:** messages stored per user, an inbox API (list, unread count,
  mark read, mark all read), short-lived subscriber tokens for browsers, and
  live updates over a WebSocket (Socket.IO with the Redis adapter, so it works
  with several API instances).
- **Accounts and API keys:** the first account is the admin, then signup
  closes; optional email verification; `test` and `live` API keys, shown once
  and stored hashed.
- **Security:** rate limits on login, signup, sending and subscriber tokens;
  security headers; argon2 password hashing; a login lockout on the queue
  dashboard.
- **Self-hosting:** a production Docker setup in one command, with automatic
  database migrations, optional automatic HTTPS (Caddy), and documented
  backups, updates and scaling. Load-tested at 20,000 notifications per minute.
- **Tools:** Swagger API docs (`/docs`), a queue dashboard (`/queues`), and
  Mailpit for local email testing.

### Node SDK: `@notifyhubjs/node` 0.1.0

- `nh.trigger()`, `nh.email.send()`, `nh.inApp.send()`,
  `nh.notifications.get()`, `nh.inbox.createToken()`, `nh.apiKeys.current()`
- Typed requests and errors (`ValidationError`, `AuthError`, `RateLimitError`…),
  automatic retries that are safe because every send carries an idempotency key
- No dependencies; ESM and CommonJS; Node.js 20+

### React inbox: `@notifyhubjs/react` 0.1.0

- `<Bell />`: a bell with a live unread badge that opens the inbox
- `<Inbox />`, plus `useNotifications()` and `useUnreadCount()` hooks for your
  own UI, and `InboxClient` for any framework
- Light and dark themes, keyboard and screen-reader accessible, token refresh
  and reconnects built in; React 18 and 19

### Examples

- [`examples/demo-shop`](examples/demo-shop): click **Buy** to get an order
  email and a bell notification from one call
- [`examples/react-inbox`](examples/react-inbox) and a one-file inbox page
  ([`examples/inbox-demo`](examples/inbox-demo/index.html))

### Known limitations

- **Channels:** email and in-app only. SMS, push and chat apps are out of scope.
- **No dashboard UI yet.** Manage accounts and API keys through the API
  (Swagger at `/docs` helps).
- **No delivery webhooks yet.** Check delivery with `GET /v1/notifications/:id`.
- **No unsubscribe links, user preferences or bounce handling yet.** Fine for
  transactional email; add them yourself for anything else.
- **Accounts:** no password change, reset or logout yet. A login token is
  valid for `JWT_EXPIRES_IN` (8 hours by default).
- **The worker logs recipients' email addresses** (an option to hide them is
  tracked in [#50](https://github.com/imanali2237/notifyhub/issues/50)).
- **The Docker image is built on your server.** A ready-made image on GitHub
  Container Registry is planned.

[0.1.1]: https://github.com/imanali2237/notifyhub/compare/v0.1.0...v0.1.1
[0.1.0]: https://github.com/imanali2237/notifyhub/releases/tag/v0.1.0
