# NotifyHub documentation

NotifyHub is an open-source, self-hosted notification platform. You run it on
your own server; your apps send notifications through its API.

> **Version 0.1.0**, the first release ([changelog](../CHANGELOG.md)). These
> docs describe what is **built today**. Planned features are listed in the
> [roadmap](architecture.md#11-roadmap) and are added here only once they work.

## Guides

| Guide | Read it when you want to... |
|---|---|
| [Getting started](getting-started.md) | Install NotifyHub, run it, create an account and an API key, send your first email |
| [Demo shop](../examples/demo-shop) | See email + in-app working together: click **Buy**, get an email and a bell notification |
| [Web dashboard](dashboard.md) | Create the admin account and log in from the browser at `/dashboard` |
| [Self-hosting in production](self-hosting.md) | Deploy on a server with Docker: one command, HTTPS, updates, backups, security |
| [Email providers](email-providers.md) | Connect Gmail, Brevo or any SMTP server; use **several providers with automatic failover** |
| [In-app inbox](in-app-inbox.md) | Show a live notification inbox (bell icon) inside your own app |
| [React inbox](../packages/react/README.md) | Drop `<Bell />` into a React app with `@notifyhubjs/react`: theming, hooks, accessibility |
| [Sending notifications](sending-notifications.md) | Call the API from your app: endpoints, templates, idempotency, tracking delivery, errors |
| [Node SDK](../packages/node/README.md) | Send from Node.js with the typed `@notifyhubjs/node` client instead of raw HTTP |
| [Configuration reference](configuration.md) | Look up **every** `.env` setting, its default and what it does |
| [Queues and workers](queues-and-workers.md) | Understand retries, the queue dashboard, concurrency and scaling |
| [Scaling](scaling.md) | Handle more traffic: tuning, more workers, more API instances, load balancer, capacity planning, measured performance |
| [Contributing](../CONTRIBUTING.md) | Set up a development copy, run the checks, open a good pull request |
| [Adding an email provider](contributing/adding-a-provider.md) | Contribute a new email provider (e.g. Amazon SES) |
| [Architecture](architecture.md) | The full design and roadmap |

## What works today

| Area | Status |
|---|---|
| Accounts | Signup, login (JWT), optional email verification (OTP), signup can be closed |
| API keys | Create / list / revoke; shown once, stored hashed; `test` and `live` keys |
| Email | ✅ `POST /v1/events/trigger` and `POST /v1/email/send` |
| Email providers | ✅ SMTP (Gmail, Mailpit, any server), Brevo — with failover |
| In-app inbox | ✅ `POST /v1/in-app/send`, subscriber tokens, inbox API, live WebSocket (`/inbox`), demo pages |
| React inbox | ✅ `@notifyhubjs/react` in [`packages/react`](../packages/react): `<Bell />`, `<Inbox />`, hooks, themes, token refresh, [on npm](https://www.npmjs.com/package/@notifyhubjs/react) |
| Reliability | Queue per channel, retries with exponential backoff, dead-letter queue, idempotency keys |
| Security checks | ✅ CodeQL scanning on every pull request; Dependabot updates (releases 14+ days old, advisories right away); see [SECURITY.md](../SECURITY.md) |
| Tracking | `GET /v1/notifications/:id` with full status history |
| Tools | Web dashboard (`/dashboard`), Swagger docs (`/docs`), queue dashboard (`/queues`), Mailpit (`:8025`) |
| Node SDK | ✅ `@notifyhubjs/node` in [`packages/node`](../packages/node): sends, tracking, inbox tokens, typed errors, safe retries, [on npm](https://www.npmjs.com/package/@notifyhubjs/node) |
| Examples | ✅ [Demo shop](../examples/demo-shop) (email + bell from one call, tested end to end in CI), [React inbox](../examples/react-inbox), [one-file inbox page](../examples/inbox-demo/index.html) |
| Quality | ✅ CI on every pull request: lint, formatting, typecheck, unit + e2e tests, production Docker stack, Node and React SDKs, demo shop ([`.github/workflows/ci.yml`](../.github/workflows/ci.yml)) |
| Deployment | ✅ Production Docker image + compose file, automatic migrations, optional HTTPS (Caddy), backups |
| Dashboard | ✅ [Web dashboard](dashboard.md) at `/dashboard`: admin account (setup code in production), signup, email verification, login, password change, sessions you can end everywhere. API keys, logs and stats planned |
| SMS, push, chat apps (Telegram, Slack…) | Not supported: NotifyHub is email + in-app only |

## Keeping these docs up to date

These docs grow with the code. **Every feature that changes how NotifyHub is
installed, configured or called must update the matching page in the same
pull request:**

- new or changed `.env` setting → [configuration.md](configuration.md) (and `.env.example`)
- new provider → [email-providers.md](email-providers.md) (or the channel's page)
- new or changed endpoint → [sending-notifications.md](sending-notifications.md)
- anything moving from "planned" to "works" → the table above
- security-relevant change (auth, tokens, what's stored, defaults) → [SECURITY.md](../SECURITY.md)'s list of built-in measures
