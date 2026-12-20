# NotifyHub — Plug-and-Play Notification Platform

> An open-source, self-hosted notification platform. Run it on your own server with one
> command; your apps integrate with one API call or SDK, and NotifyHub delivers **email** and
> **in-app** notifications, with templates, preferences, queuing, retries and delivery logs.
>
> **Channels: email and in-app only.** NotifyHub deliberately supports just these two and does
> them well. SMS, push, chat apps and other channels are out of scope.
>
> **Budget: $0.** Every tool in this document is free and open source or has a free tier.

---

## 1. What the system does

```ts
// Inside ANY client app (Node, Python, PHP, mobile backend...)
await notify.trigger('order-shipped', {
  to: { subscriberId: 'user_123', email: 'ali@example.com' },
  payload: { orderId: 'A42', eta: 'Tomorrow' },
  idempotencyKey: 'order-A42-shipped',
});
```

NotifyHub then:

1. Authenticates the tenant by API key
2. Loads the `order-shipped` workflow (which channels, in what order, with what delays)
3. Checks the subscriber's preferences (opted out of marketing email? quiet hours?)
4. Renders templates per channel (email subject/HTML/text, in-app title/body/link)
5. Pushes jobs to channel queues
6. Workers send through the providers the operator configured in `.env` (Gmail SMTP, Brevo, any SMTP server; the built-in inbox for in-app)
7. Retries on failure, fails over to the next email provider, logs every status change
8. Fires outbound webhooks to the client app (`delivered`, `failed`, `read`)

### How it is distributed

- **Open source, self-hosted.** Whoever runs NotifyHub (the *operator*) clones the repo or uses the Docker image and runs it on their own infrastructure. There is no hosted/SaaS version and no billing.
- **One installation = one organization.** The operator puts their own provider credentials (SMTP server, Brevo API key, ...) in `.env`. Nothing is stored per customer, so no credential encryption or per-tenant provider setup is needed.
- **Operator-controlled access.** The first account created is the admin. `SIGNUP_ENABLED` (default `false`) decides whether more accounts can be created; `EMAIL_VERIFICATION_REQUIRED` decides whether they need an emailed OTP.
- **Everything configurable via `.env`,** with sensible defaults in code, validated at startup.
- **SDKs on npm** (`@notifyhubjs/node` for Node, `@notifyhubjs/react` for the inbox UI) points at the operator's own NotifyHub URL.

---

## 2. High-level architecture

```mermaid
flowchart LR
    subgraph Clients["Client Applications"]
        A1[Any Backend<br/>via REST / SDK]
        A2[Frontend App<br/>with Inbox widget]
    end

    subgraph NH["NotifyHub"]
        API[API Service<br/>NestJS]
        WF[Workflow Engine]
        Q[(Redis<br/>BullMQ Queues)]
        subgraph Workers["Channel Workers"]
            W1[Email Worker]
            W2[In-app Worker]
        end
        WH[Webhook Dispatcher<br/>status events]
        WS[WebSocket Gateway<br/>Socket.IO]
        PG[(PostgreSQL<br/>config data)]
        MG[(MongoDB<br/>logs & in-app feed)]
        DASH[Dashboard<br/>React, served by the API]
    end

    subgraph Providers["Provider Adapters"]
        P1[Gmail SMTP / Brevo / Mailpit / any SMTP]
        P2[Inbox<br/>MongoDB + WebSocket]
    end

    A1 -->|API key| API
    A2 <-->|real-time| WS
    API --> WF
    WF --> Q
    Q --> W1 & W2
    W1 --> P1
    W2 --> P2
    P2 --> WS
    Workers --> WH
    WH -->|status events| A1
    API --> PG
    WF --> PG
    Workers --> MG
    DASH --> API
```

---

## 3. Request lifecycle

```mermaid
sequenceDiagram
    participant App as Client App
    participant API as API Service
    participant R as Redis
    participant WF as Workflow Engine
    participant Q as BullMQ
    participant W as Email Worker
    participant P as Email Provider
    participant DB as MongoDB (logs)

    App->>API: POST /v1/events/trigger (x-api-key)
    API->>API: Validate DTO + resolve tenant
    API->>R: SETNX idempotencyKey (TTL 24h)
    alt Duplicate key
        API-->>App: 200 { status: "duplicate", notificationId }
    else New request
        API->>DB: Create notification (status: queued)
        API->>Q: Add job to "workflow" queue
        API-->>App: 202 Accepted { notificationId }
        Q->>WF: Process workflow job
        WF->>WF: Load workflow, check preferences, render templates
        WF->>Q: Add job to "email" queue
        Q->>W: Process email job
        W->>P: send()
        alt Success
            P-->>W: messageId
            W->>DB: status = sent
        else Failure
            W->>Q: Retry with exponential backoff
            Note over W,Q: After max attempts → Dead Letter Queue
        end
    end
```

---

## 4. Core components

| Component | Responsibility |
|---|---|
| **API Service** | REST API, API-key auth guard, DTO validation, idempotency, rate limiting (per IP, email and API key), Swagger docs |
| **Workflow Engine** | Resolves workflow steps (channel, delay, digest, fallback), applies subscriber preferences and quiet hours, renders templates |
| **Channel Workers** | One BullMQ queue + worker per channel; isolated so a slow email provider never delays in-app messages |
| **Provider Adapters** | Strategy pattern; each provider implements one interface; the operator enables providers and their order in `.env` |
| **WebSocket Gateway** | Pushes in-app notifications in real time; Redis adapter so it scales across instances |
| **Webhook Dispatcher** (planned) | Sends signed (HMAC-SHA256) status events back to client apps, with its own retries |
| **Dashboard** | React app (Vite + Tailwind) built into the server image and served by the API at `/dashboard`: accounts ✅ ([guide](dashboard.md)); next API keys, logs explorer, stats, templates with live preview |
| **SDK + Inbox widget** | `@notifyhubjs/node` (typed Node client) and `@notifyhubjs/react` (`<Inbox />` bell component) |

---

## 5. Monorepo structure

```
notifyhub/
├── apps/
│   ├── api/                  # NestJS REST API + WebSocket gateway
│   ├── worker/               # NestJS standalone app running BullMQ processors
│   └── dashboard/            # Web dashboard ✅ built: dashboard/ (React + Vite), served by the API
├── packages/
│   ├── core/                 # Shared domain types, DTOs, enums
│   ├── providers/            # Provider interfaces + adapters (email, in-app)
│   ├── templates/            # Handlebars/MJML rendering
│   ├── node/                 # @notifyhubjs/node (npm) ✅ built: packages/node
│   └── react/                # @notifyhubjs/react <Bell /> <Inbox /> ✅ built: packages/react
├── examples/
│   └── demo-shop/            # Tiny e-commerce app that uses the SDK (your live demo)
├── docker/
│   └── docker-compose.yml
├── docs/
│   └── architecture.md       # this file
└── load-tests/
    └── trigger.k6.js
```

Use **pnpm workspaces** or **Nx** (both free). Running `api` and `worker` as separate processes is a key design point: you can scale workers independently of the API.

---

## 6. Data model

**PostgreSQL** holds configuration (relational, low volume, needs consistency).
**MongoDB** holds notification logs and the in-app feed (high volume, append-heavy, flexible payloads).

```mermaid
erDiagram
    TENANT ||--o{ API_KEY : has
    TENANT ||--o{ SUBSCRIBER : has
    TENANT ||--o{ WORKFLOW : defines
    TENANT ||--o{ WEBHOOK_ENDPOINT : registers
    WORKFLOW ||--o{ WORKFLOW_STEP : contains
    WORKFLOW_STEP ||--o| TEMPLATE : uses
    SUBSCRIBER ||--o{ PREFERENCE : sets

    TENANT {
        uuid id PK
        string name
        int rate_limit_per_min
        timestamp created_at
    }
    API_KEY {
        uuid id PK
        uuid tenant_id FK
        string key_hash
        string prefix
        string environment "dev | prod"
        timestamp revoked_at
    }
    SUBSCRIBER {
        uuid id PK
        uuid tenant_id FK
        string external_id "client app's user id"
        string email
        string timezone
    }
    WORKFLOW {
        uuid id PK
        uuid tenant_id FK
        string trigger_key "e.g. order-shipped"
        string category "transactional | marketing | security"
        bool active
    }
    WORKFLOW_STEP {
        uuid id PK
        uuid workflow_id FK
        int order
        string type "channel | delay | digest"
        string channel "email | in_app"
        jsonb config "delayMs, digestWindow"
        uuid template_id FK
    }
    TEMPLATE {
        uuid id PK
        string channel
        string subject
        text body "Handlebars / MJML"
        int version
    }
    PREFERENCE {
        uuid id PK
        uuid subscriber_id FK
        string category
        string channel
        bool enabled
    }
    WEBHOOK_ENDPOINT {
        uuid id PK
        uuid tenant_id FK
        string url
        string secret
        string[] events
    }
```

Provider credentials are **not** in the database: the operator sets them in `.env` (see Section 7).

**MongoDB collections**

```js
// notifications — one document per message per channel
{
  _id, tenantId, subscriberId, workflowKey, channel,
  provider, status,            // queued | sent | delivered | failed | read
  attempts, lastError,
  payload, renderedContent,
  idempotencyKey,
  events: [{ status, at, meta }],   // full audit trail
  createdAt
}
// Indexes: { tenantId: 1, createdAt: -1 }, { tenantId: 1, subscriberId: 1, status: 1 },
//          TTL index on createdAt (e.g. 30 days) so logs don't grow forever

// inbox_messages — in-app feed
{ _id, tenantId, subscriberId, title, body, actionUrl, readAt, seenAt, createdAt }
```

---

## 7. Plug-and-play provider design

```ts
// packages/providers/src/interfaces.ts
export interface SendResult {
  success: boolean;
  providerMessageId?: string;
  retryable?: boolean;      // e.g. 429 or 5xx → retry; invalid address → don't
  error?: string;
}

export interface ChannelProvider<TMessage> {
  readonly id: string;          // 'smtp', 'brevo', 'inbox'
  readonly channel: Channel;    // 'email' | 'in_app'
  send(message: TMessage): Promise<SendResult>;   // credentials are read from .env when the provider is created
}
```

Which providers are used, and in what order, is operator config:

```env
EMAIL_PROVIDERS=brevo,smtp     # try Brevo first, fall back to SMTP if it fails
BREVO_API_KEY=...
SMTP_HOST=smtp.gmail.com
SMTP_USER=...
SMTP_PASS=...
```

```ts
// packages/providers/src/registry.ts
@Injectable()
export class ProviderRegistry {
  private providers = new Map<string, ChannelProvider<any>>();

  register(provider: ChannelProvider<any>) {
    this.providers.set(provider.id, provider);
  }

  get(id: string) {
    const p = this.providers.get(id);
    if (!p) throw new Error(`Provider ${id} not registered`);
    return p;
  }
}
```

```ts
// Dynamic module so other developers can plug in their own provider
@Module({})
export class ProvidersModule {
  static forRoot(options: { extraProviders?: Type<ChannelProvider<any>>[] } = {}): DynamicModule {
    const builtIn = [SmtpEmailProvider, BrevoEmailProvider, InboxProvider];
    const all = [...builtIn, ...(options.extraProviders ?? [])];
    return {
      module: ProvidersModule,
      providers: [
        ...all,
        {
          provide: ProviderRegistry,
          useFactory: (...instances: ChannelProvider<any>[]) => {
            const registry = new ProviderRegistry();
            instances.forEach((i) => registry.register(i));
            return registry;
          },
          inject: all,
        },
      ],
      exports: [ProviderRegistry],
    };
  }
}
```

Adding a new **email** provider (e.g. Amazon SES, Mailgun) = one class + one line. The core never changes.

---

## 8. Queue and reliability design

```mermaid
flowchart TD
    T[Trigger] --> WQ[workflow queue]
    WQ --> E[email queue]
    WQ --> I[in-app queue → Mongo + WebSocket]
    WQ --> D[digest queue<br/>delayed jobs]
    E -->|provider failed| FO{Another email<br/>provider configured?}
    FO -->|yes| E2[Try next provider]
    FO -->|no| R{attempts < 5?}
    I -->|failed, retryable| R
    R -->|yes| BO[Exponential backoff<br/>2s, 4s, 8s, 16s]
    BO --> E
    R -->|no| DLQ[Dead Letter Queue]
    DLQ --> LOG[Mark failed + webhook event]
```

Reliability checklist:

- **Idempotency**: `SETNX idem:{tenantId}:{key}` in Redis with a 24h TTL, plus a unique index in Mongo as a second guard
- **Retry only retryable errors**: providers return `retryable: false` for invalid email addresses
- **Per-channel queues** with separate concurrency settings
- **Rate limiting**: fixed-window counters in Redis (one atomic Lua script), per IP and per email for login, per IP for signup and verification, per API key for sending and subscriber tokens; `429` + `Retry-After`
- **Graceful shutdown**: workers finish in-flight jobs on `SIGTERM`
- **Digest**: first event creates a delayed job keyed by `{subscriber}:{workflow}`; later events append to a Redis list; when the job fires it sends one combined message
- **Quiet hours**: compute delay from subscriber timezone and enqueue with `delay`
- **Secrets stay in `.env`**: provider credentials are never stored in the database or returned by the API

---

## 9. Channels and providers ($0)

NotifyHub supports exactly two channels:

| Channel | How it is delivered | Cost |
|---|---|---|
| **Email** | Through the operator's email providers (below), with failover | Free options available |
| **In-app** | Built in: stored in MongoDB, pushed live over Socket.IO to the operator's app | Free, no third party |

SMS, push notifications, chat apps (Telegram, Discord, Slack, WhatsApp) and other channels are
**out of scope**: they are not planned and won't be added.

### Email — SMTP is perfect

| Option | Cost | Notes |
|---|---|---|
| **Mailpit** (local Docker SMTP catcher with web UI) | Free | Use 90% of the time in development. Nothing is really sent, you see every email in a browser |
| **Gmail SMTP** with an App Password | Free | Enable 2-Step Verification → create App Password. Fine for demos (Gmail has a daily sending cap of roughly a few hundred) |
| **Brevo** | Free forever: 300 emails/day, SMTP + REST API | Good second "real" provider; shows multi-provider support |
| **Resend** | Free: 3,000/month, 100/day | Needs a verified domain to send to others, and a domain costs money, so it is optional |

---

## 10. Infrastructure — self-hosted, 100% free

### Running it (development and self-hosting: everything in Docker)

One command starts the databases, queues, API and worker: `npm run dev` (development). Self-hosters will get a production `docker compose` file that also runs the API and worker containers.

```yaml
# docker/docker-compose.yml
services:
  postgres:
    image: postgres:16
    environment:
      POSTGRES_USER: notifyhub
      POSTGRES_PASSWORD: notifyhub
      POSTGRES_DB: notifyhub
    ports: ["5432:5432"]
    volumes: [pg_data:/var/lib/postgresql/data]

  mongo:
    image: mongo:7
    ports: ["27017:27017"]
    volumes: [mongo_data:/data/db]

  redis:
    image: redis:7
    ports: ["6379:6379"]

  mailpit:
    image: axllent/mailpit
    ports:
      - "1025:1025"   # SMTP
      - "8025:8025"   # Web UI → http://localhost:8025

  # Optional observability (Phase 7)
  prometheus:
    image: prom/prometheus
    ports: ["9090:9090"]
  grafana:
    image: grafana/grafana
    ports: ["3001:3000"]

volumes:
  pg_data:
  mongo_data:
```

### Full free stack

| Need | Free choice |
|---|---|
| Backend | NestJS, BullMQ, Socket.IO, Prisma or TypeORM, Mongoose |
| Frontend | Next.js, Tailwind, shadcn/ui |
| Templates | Handlebars, MJML |
| Databases | PostgreSQL, MongoDB, Redis in Docker |
| Distribution | Public GitHub repo, Docker images (Docker Hub + GitHub Container Registry), SDKs on npm |
| Observability | Prometheus + Grafana (self-hosted), OpenTelemetry, Jaeger |
| Load testing | k6 |
| CI/CD | GitHub Actions (free for public repos) |
| SDK publishing | npm (free for public packages) |
| API docs | `@nestjs/swagger` |

Free-tier limits of third-party providers (Brevo, Gmail, ...) change over time, so check each provider's current page before you rely on it.

---

## 11. Roadmap

### Phase 1 — Foundation (Weeks 1–2)
- [ ] Monorepo setup (pnpm workspaces / Nx), ESLint, Prettier, Husky
- [ ] Docker Compose with Postgres, Mongo, Redis, Mailpit
- [ ] Tenant + API key module (store only hashed keys, show the key once)
- [ ] `ApiKeyGuard` + tenant context via `AsyncLocalStorage` or request scope
- [ ] Subscriber CRUD API
- [ ] `POST /v1/events/trigger` that sends an email synchronously through Mailpit
- [ ] Swagger docs

### Phase 2 — Async and reliable (Weeks 3–4)
- [ ] Separate `worker` app with BullMQ processors
- [ ] `workflow` queue + `email` queue
- [ ] Retries with exponential backoff, retryable vs non-retryable errors
- [ ] Dead letter queue + Bull Board UI for inspecting queues
- [ ] Idempotency keys
- [ ] Notification status lifecycle + event history in Mongo
- [ ] Integration tests with Testcontainers

### Phase 3 — Channels and provider system (Weeks 5–6)
- [ ] `ChannelProvider` interface + `ProviderRegistry` + dynamic module
- [ ] Email: Mailpit, Gmail SMTP, Brevo
- [ ] Provider selection and order via `.env` (e.g. `EMAIL_PROVIDERS=brevo,smtp`)
- [ ] Provider priority + failover (Brevo down → Gmail SMTP)

### Phase 4 — In-app and real-time (Week 7)
- [x] Socket.IO gateway with Redis adapter, subscriber auth via short-lived subscriber tokens
- [x] Inbox API: list, unread count, mark read / mark all read
- [x] `@notifyhubjs/react` (`packages/react`): `<Bell />`, `<Inbox />`, hooks, framework-agnostic `InboxClient`, token refresh, reconnects, themes, accessible

### Phase 5 — Smart features (Weeks 8–9)
- [ ] Workflow steps: channel, delay, digest
- [ ] Subscriber preferences per category and channel (email / in-app)
- [ ] Quiet hours by timezone
- [x] Rate limiting (login, signup, verification, sending, subscriber tokens), counters in Redis
- [ ] Outbound webhooks with HMAC signatures and retries

### Phase 6 — Dashboard and SDK (Weeks 10–11)
- [x] Web dashboard served by the API at `/dashboard`: admin account, signup, email verification, login
- [ ] Dashboard: API keys, workflows, provider status (read-only, configured in `.env`)
- [ ] Template editor with live preview (Handlebars + MJML)
- [ ] Logs explorer with filters (status, channel, subscriber, date)
- [ ] Stats: sent / failed / delivery rate per channel
- [x] `@notifyhubjs/node` Node SDK (`packages/node`): typed sends, tracking, inbox tokens, typed errors, retries with idempotency, ESM + CJS, tested in CI
- [x] Publish `@notifyhubjs/node` and `@notifyhubjs/react` to npm (v0.1.0)
- [x] `examples/demo-shop` using the SDK end to end

### Phase 7 — Production polish (Week 12)
- [ ] OpenTelemetry tracing across API → queue → worker
- [ ] Prometheus metrics (queue depth, latency, success rate) + Grafana dashboard
- [ ] Structured logging with Pino and correlation IDs
- [ ] k6 load test, publish results in README
- [x] GitHub Actions CI (lint, typecheck, unit + e2e tests, build, production Docker stack smoke test)
- [x] Publish the Docker images on release (Docker Hub + GHCR, amd64 + arm64, SBOM + provenance)
- [x] Production `docker compose` file + self-hosting guide (env reference, upgrades, backups)
- [x] LICENSE (MIT), SECURITY.md (private vulnerability reporting)
- [ ] CONTRIBUTING.md, issue templates
- [ ] README with architecture diagram, design decisions, 2-minute demo video

---

## 12. What makes this stand out

- A README that explains **why**: BullMQ vs Kafka, Postgres + Mongo split, how duplicate sends are prevented if a worker crashes mid-job
- Real numbers from k6 ("X notifications/sec on a single machine")
- A published npm SDK and a working embeddable `<Inbox />` widget
- A demo app that actually uses the platform, plus a portfolio site and short demo video (no live deployment needed)
- Self-hosting in one command: clone, fill in `.env`, run
- Clean provider extension story: "add a provider in one class"

Start with Phases 1–3 and make them solid. A reliable email + in-app system with good retries and logs is already a top-tier portfolio project.
