# NotifyHub

**Self-hosted email and in-app notifications for your app:** run it on your
own server with one Docker command, and send both with one API call.

[![CI](https://github.com/imanali2237/notifyhub/actions/workflows/ci.yml/badge.svg)](https://github.com/imanali2237/notifyhub/actions/workflows/ci.yml)
[![Release](https://img.shields.io/github/v/release/imanali2237/notifyhub)](https://github.com/imanali2237/notifyhub/releases)
[![npm: @notifyhubjs/node](https://img.shields.io/npm/v/@notifyhubjs/node?label=@notifyhubjs/node)](https://www.npmjs.com/package/@notifyhubjs/node)
[![npm: @notifyhubjs/react](https://img.shields.io/npm/v/@notifyhubjs/react?label=@notifyhubjs/react)](https://www.npmjs.com/package/@notifyhubjs/react)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue)](LICENSE)

**[Website and live demo](https://notifyhub-website.vercel.app)** ·
**npm:** [`@notifyhubjs/node`](https://www.npmjs.com/package/@notifyhubjs/node) (Node.js SDK) ·
[`@notifyhubjs/react`](https://www.npmjs.com/package/@notifyhubjs/react) (React inbox)

<p align="center">
  <img src="docs/assets/demo.gif" width="640" alt="The demo shop: clicking Buy sends an order email and rings the in-app bell; the message appears in the bell and the email arrives in the mailbox">
</p>
<p align="center"><sub>The <a href="examples/demo-shop">demo shop</a>: one <code>trigger()</code> call sends the order email and rings the bell.</sub></p>

## Quick start

```bash
git clone https://github.com/imanali2237/notifyhub.git && cd notifyhub
npm install && cp .env.example .env && npm run dev   # NotifyHub on localhost:3000
npm install @notifyhubjs/node                                # then, in your app
```

```ts
import { NotifyHub } from '@notifyhubjs/node';

const nh = new NotifyHub({
  apiKey: process.env.NOTIFYHUB_API_KEY!,
  baseUrl: 'http://localhost:3000',
});

await nh.trigger({
  event: 'order-shipped',
  to: { subscriberId: 'user_123', email: 'sara@example.com' },
  payload: { orderId: 'A42' },
  channels: {
    email: { subject: 'Order {{orderId}} shipped', text: 'It is on its way.' },
    in_app: { title: 'Order {{orderId}} shipped', body: 'It is on its way.' },
  },
});
```

Needs Node.js 20.19+ and Docker. Every email lands in a local test inbox at
http://localhost:8025 until you [connect a real provider](docs/email-providers.md). Next:
[create your account and API key](docs/getting-started.md#5-create-your-account),
add the bell to a React app with [`<Bell />`](packages/react/README.md), or
[try the demo shop](examples/demo-shop).

## Why NotifyHub

- **Self-hosted.** Your server, your data, your email provider: credentials stay in your `.env`, and there is no per-message bill.
- **Delivery you can rely on.** Queues, retries with backoff, failover between email providers (e.g. Brevo, then SMTP), idempotency keys, and the full history of every notification.
- **A live in-app inbox.** Messages reach your users' browsers instantly over a WebSocket; `@notifyhubjs/react` gives you a `<Bell />` with an unread badge in one line.
- **Open source (MIT).** TypeScript, a typed Node SDK, tested end to end in CI, and documented.

<details>
<summary><b>Sending without the SDK</b> (any language, plain HTTP)</summary>

```bash
curl -X POST http://localhost:3000/v1/email/send \
  -H "x-api-key: nh_live_..." -H "Content-Type: application/json" \
  -d '{
    "to": { "subscriberId": "user_123", "email": "sara@example.com", "name": "Sara" },
    "payload": { "orderId": "A42" },
    "subject": "Order {{orderId}} shipped",
    "html": "<p>Hi {{subscriber.name}}, order <b>{{orderId}}</b> is on its way.</p>",
    "idempotencyKey": "order-A42-shipped"
  }'
```

All endpoints: [Sending notifications](docs/sending-notifications.md), or the Swagger docs at http://localhost:3000/docs.

</details>

---

## 📚 Documentation

| Guide | |
|---|---|
| [Getting started](docs/getting-started.md) | Install, run, create an account and API key, send your first email |
| [Web dashboard](docs/dashboard.md) | Create the admin account and log in from the browser |
| [Self-hosting in production](docs/self-hosting.md) | Docker deployment: one command, HTTPS, updates, backups, security checklist |
| [Email providers](docs/email-providers.md) | Gmail, Brevo, any SMTP server — and **several providers with automatic failover** |
| [In-app inbox](docs/in-app-inbox.md) | A live notification inbox (bell icon) inside your own app |
| [React inbox](packages/react/README.md) | `@notifyhubjs/react`: `<Bell />`, `<Inbox />` and hooks |
| [Sending notifications](docs/sending-notifications.md) | Endpoints, templates, idempotency, tracking delivery, errors |
| [Node SDK](packages/node/README.md) | The `@notifyhubjs/node` client: typed sends, retries, errors, inbox tokens |
| [Configuration reference](docs/configuration.md) | Every `.env` setting with its default |
| [Queues and workers](docs/queues-and-workers.md) | Retries, the queue dashboard, concurrency |
| [Scaling](docs/scaling.md) | More workers and API instances, load balancing, capacity planning — **tested at 20,000 notifications/min** |
| [Adding a provider or channel](docs/contributing/adding-a-provider.md) | Contributor guide |
| [Architecture](docs/architecture.md) | Full design and roadmap |
| [Changelog](CHANGELOG.md) | What's in each release, known limitations, upgrade notes |

---

## Features

**Works today**

- **Self-hosted, one command** — `npm run dev` for development; `docker compose ... up -d` for production, with optional automatic HTTPS ([guide](docs/self-hosting.md))
- **Email** through **SMTP** (Gmail, any server, Mailpit for local testing) and **Brevo**
- **Provider failover** — list providers in order (`EMAIL_PROVIDERS=brevo,smtp`); if one fails, the next takes over
- **In-app inbox** — messages appear **instantly** in your app over a WebSocket (Socket.IO + Redis), with an inbox API (list, unread count, mark read), secure per-user tokens and a [demo page](examples/inbox-demo/index.html)
- **React inbox** — [`@notifyhubjs/react`](packages/react): drop in `<Bell />` for a live unread badge and inbox list; light/dark themes, accessible, token refresh and reconnects built in, plus hooks for your own UI ([example app](examples/react-inbox))
- **Reliable delivery** — queue per channel, retries with exponential backoff, dead-letter queue, idempotency keys
- **Scales out** — run more workers or API instances with the same `.env`; load-tested at 20,000 notifications/min on a laptop ([details](docs/scaling.md#8-measured-performance))
- **Delivery tracking** — every notification's status and full history
- **Templates** — Handlebars with automatic HTML escaping
- **Accounts and API keys** — the first account is the admin; API keys are shown once and stored hashed
- **Web dashboard** — served by the API at `/dashboard`: create the admin account (protected by a setup code in production), sign up, verify your email, log in, change your password; sessions in an httpOnly cookie that can be ended everywhere ([guide](docs/dashboard.md); API keys, logs and stats are next)
- **Rate limiting** — login, signup and sending are limited per IP, email or API key, with counters in Redis shared by every API instance ([settings](docs/configuration.md#rate-limiting))
- **Everything configurable via `.env`**, validated at startup
- **Built-in tools** — Swagger API docs, queue dashboard (Bull Board), Mailpit test inbox
- **Plug-and-play email providers** — a new email service (e.g. SES) is one class + one line
- **Node SDK** — [`@notifyhubjs/node`](packages/node): typed client with safe automatic retries, typed errors and inbox tokens; zero dependencies, ESM + CommonJS

**Channels:** NotifyHub focuses on **email** and **in-app** only. SMS, push and chat apps are out of scope.

**Planned** (see the [roadmap](docs/architecture.md#11-roadmap)): subscribers and preferences, workflows, outbound webhooks, more dashboard pages (API keys, logs, stats).

---

## Running it

### Development

Requirements: Node.js 20.19+ / 22.12+ / 24+, Docker.

```bash
git clone https://github.com/imanali2237/notifyhub.git
cd notifyhub
npm install
cp .env.example .env        # works as is locally; use real secrets anywhere else (openssl rand -hex 32)
npm run dev
```

| What | URL |
|---|---|
| API | http://localhost:3000 |
| Web dashboard | http://localhost:5175/dashboard/ with `npm run dashboard:dev` ([details](docs/dashboard.md#development)) |
| API docs (Swagger) | http://localhost:3000/docs |
| Queue dashboard | http://localhost:3000/queues |
| Mailpit (test inbox) | http://localhost:8025 |

Then follow [Getting started](docs/getting-started.md#5-create-your-account) to
create your account and API key and send your first email.

**See both channels at once:** the [demo shop](examples/demo-shop) is a small
React + Express app where clicking **Buy** sends an order email and rings the
in-app bell. With NotifyHub running:

```bash
cd examples/demo-shop && npm install && npm run setup && npm run dev   # → http://localhost:5174
```

### Production (Docker)

Requirements: a Linux server (x86-64 or ARM) with Docker. No Node.js needed.

```bash
git clone https://github.com/imanali2237/notifyhub.git && cd notifyhub
cp .env.production.example .env.production      # set passwords, secrets, email
docker compose -f docker/docker-compose.prod.yml --env-file .env.production up -d
```

This pulls the published images, [`iman04/notifyhub`](https://hub.docker.com/r/iman04/notifyhub)
and [`iman04/notifyhub-migrate`](https://hub.docker.com/r/iman04/notifyhub-migrate)
(also on `ghcr.io/imanali2237/`). Add `--build` to build them from source instead.

HTTPS, updates, backups and scaling: [Self-hosting guide](docs/self-hosting.md).

---

## Architecture

```
your app ──► API (NestJS) ──► Redis queue (BullMQ) ──► worker ──► providers (SMTP, Brevo, ...)
               │   │                                      │
               │   └─► PostgreSQL (accounts, API keys)    ├─► MongoDB in-app inbox
               └─────► MongoDB (notifications, history) ◄─┘      │ Redis pub/sub
                                                                 ▼
your users' browsers ◄──────── WebSocket /inbox (Socket.IO) ── API
```

1. Your app calls `POST /v1/email/send`, `/v1/in-app/send` or `/v1/events/trigger` with an `x-api-key`
2. The API validates the request, checks the idempotency key, saves the notification (`queued`), adds a job to the channel's queue and answers `202` in milliseconds
3. A worker takes the job, renders the templates and sends through the configured providers in order, failing over when one fails
4. The result (`sent` / `retrying` / `failed`, which provider, every attempt) is recorded and available at `GET /v1/notifications/:id`
5. In-app messages are saved to the user's inbox and pushed live through Redis to the API's WebSocket, reaching every open tab

The API and worker are **separate processes**: workers scale independently,
and requests are still accepted while workers are down.

---

## Tech stack

| Layer | Choice |
|---|---|
| API & worker | [NestJS](https://nestjs.com/) 12, TypeScript (ESM), Node.js |
| Accounts & API keys | PostgreSQL + [Prisma](https://www.prisma.io/) 7 |
| Notifications & history | MongoDB + Mongoose |
| Queues, codes, idempotency | Redis + [BullMQ](https://docs.bullmq.io/) |
| Email | nodemailer (SMTP), Brevo REST API |
| Real-time | Socket.IO with the Redis adapter |
| Templates | Handlebars |
| Validation | class-validator (requests), zod (configuration) |
| Auth | argon2id (passwords), JWT, SHA-256 hashed API keys |
| Docs & tools | Swagger (`@nestjs/swagger`), Bull Board, Mailpit |
| Testing & quality | Vitest, Supertest, oxlint, Prettier |

---

## Repository structure

```
├── .github/workflows/ci.yml    # CI: lint, typecheck, tests, e2e, production Docker stack, Node + React SDKs, dashboard, demo shop
├── .github/workflows/codeql.yml  # CodeQL security scanning
├── Dockerfile                  # Production image (API + worker + dashboard, and migrations)
├── dashboard/                  # Web dashboard (React + Vite + Tailwind), served by the API at /dashboard
├── docker/docker-compose.yml   # Development: PostgreSQL, MongoDB, Redis, Mailpit
├── docker/docker-compose.prod.yml  # Production: full stack, optional HTTPS (Caddy)
├── docs/                       # Guides (start at docs/README.md)
├── examples/demo-shop/         # Demo: Buy sends an email and rings the bell (Express + React)
├── examples/inbox-demo/        # One-file live inbox page
├── examples/react-inbox/       # Vite + React app using @notifyhubjs/react
├── packages/node/              # Node SDK: the `@notifyhubjs/node` npm package
├── packages/react/             # React inbox: the `@notifyhubjs/react` npm package
├── prisma/                     # PostgreSQL schema + migrations
├── src/
│   ├── main.ts / worker.ts     # The two entry points: API and worker
│   ├── auth/  api-keys/  otp/  # Accounts, login, email verification, API keys
│   ├── dashboard/              # Serves the built web dashboard at /dashboard
│   ├── events/                 # Sending endpoints: /v1/events/trigger, /v1/email/send, /v1/in-app/send
│   ├── inbox/                  # In-app inbox: storage, subscriber tokens, inbox API, WebSocket
│   ├── notifications/          # Notification storage + GET /v1/notifications/:id
│   ├── channels/               # Channel definitions: email and in_app
│   ├── providers/              # Provider contract, registry with failover, SMTP, Brevo, inbox
│   ├── queues/                 # BullMQ setup + queue dashboard
│   ├── rate-limit/             # @RateLimit() guard, counters in Redis
│   ├── worker/                 # Job processors
│   ├── templates/              # Handlebars rendering
│   ├── config/                 # .env schema and defaults
│   └── ...                     # health, mail, redis, database, common
└── test/                       # End-to-end tests
```

---

## Design decisions

- **BullMQ over Kafka** — retries, delays, backoff and a dead-letter queue come built in, and Redis is already needed for verification codes and idempotency.
- **PostgreSQL + MongoDB** — accounts and keys are relational and need consistency; notification logs are high-volume, append-heavy and expire after 30 days.
- **One queue per channel** — a slow channel never blocks another, and each gets its own concurrency.
- **Two-layer idempotency** — `SET NX` in Redis plus a unique index in MongoDB, so a repeated request never sends twice.
- **Separate API and worker processes** — scale workers independently; accept requests even when workers are down.
- **Provider failover with three failure kinds** — temporary (try next, retry later), provider (try next), message (stop) — so backups are used when they can help and never when they can't.
- **Self-hosted configuration** — provider credentials live in the operator's `.env`, never in the database or API responses.
- **Subscriber tokens for browsers** — the inbox UI never sees an API key; your backend exchanges it for a short-lived token scoped to one user, signed with its own derived key.

---

## Roadmap

- [x] **Foundation:** Docker Compose, accounts + API keys, Swagger
- [x] **Async and reliable:** worker, BullMQ queues, retries + backoff, dead-letter queue, Bull Board, idempotency, status history
- [x] **Channels and providers:** provider registry, SMTP + Brevo with failover, in-app inbox (email and in-app are the only channels)
- [x] **In-app and real-time:** Socket.IO gateway, inbox API, `@notifyhubjs/react` (`<Bell />`, `<Inbox />`, hooks)
- [ ] **Smart features:** subscribers, workflows, delays, digests, preferences, quiet hours, ~~rate limiting~~ ✅, outbound webhooks
- [ ] **Dashboard and SDK:** web dashboard (~~login and signup~~ ✅, API keys, logs explorer, stats), template editor, ~~`@notifyhubjs/node` (Node SDK)~~ ✅ and ~~`@notifyhubjs/react`~~ ✅ (on npm), ~~demo app~~ ✅
- [ ] **Production polish:** ~~production Docker Compose + self-hosting guide~~ ✅, ~~load tests~~ ✅, ~~CI~~ ✅, OpenTelemetry, metrics, structured logging

---

## Contributing

Bug reports, fixes, docs and new **email providers** are welcome; new channels
(SMS, push, chat) are out of scope. Setup, the checks to run, commit style and
the "update the docs" rule are in **[CONTRIBUTING.md](CONTRIBUTING.md)**. New
here? Look for issues labelled
[`good first issue`](https://github.com/imanali2237/notifyhub/labels/good%20first%20issue).

---

## Security

Found a vulnerability? Please **don't open a public issue**: report it privately
as described in [SECURITY.md](SECURITY.md).

---

## License

[MIT](LICENSE)
