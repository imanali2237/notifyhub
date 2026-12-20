# Contributing to NotifyHub

Thanks for helping! Bug reports, fixes, docs improvements and new email
providers are all welcome. This page explains how to get set up, what to run
before you open a pull request, and what's in and out of scope.

- **Found a bug?** [Open a bug report](https://github.com/imanali2237/notifyhub/issues/new/choose).
- **Found a security problem?** Don't open an issue: report it privately as
  described in [SECURITY.md](SECURITY.md).
- **Looking for something to work on?** Try an issue labelled
  [`good first issue`](https://github.com/imanali2237/notifyhub/labels/good%20first%20issue)
  or [`help wanted`](https://github.com/imanali2237/notifyhub/labels/help%20wanted).
  Leave a comment first so two people don't work on the same thing.

## Scope: email and in-app only

NotifyHub delivers exactly two channels: **email** and **in-app**. Keeping it
to two is what keeps it small, reliable and easy to self-host.

| Welcome | Not accepted |
|---|---|
| New **email providers** (Amazon SES, Mailgun, Postmark…): see [Adding an email provider](docs/contributing/adding-a-provider.md) | New **channels**: SMS, push, chat apps (Telegram, Slack, WhatsApp…) |
| Bug fixes, tests, performance, accessibility | Features that need a hosted service: NotifyHub is self-hosted only |
| Docs: clearer guides, fixes, examples | |
| Improvements to the in-app inbox, the Node SDK and `@notifyhubjs/react` | |

Planning something big (a new feature, a new dependency, a change to the API)?
Open a feature request first, so we can agree on the approach before you
spend time on it.

## Set up

You need **Node.js 20.19+, 22.12+ or 24+** and **Docker**.

```bash
git clone https://github.com/<you>/notifyhub.git && cd notifyhub
npm install
cp .env.example .env   # works as is for local development
npm run dev            # databases in Docker, then the API and worker, rebuilt on save
```

The API runs on http://localhost:3000 (Swagger docs at `/docs`), and every
email lands in Mailpit at http://localhost:8025. The full walkthrough,
including creating an account and an API key, is in
[Getting started](docs/getting-started.md). To see both channels working,
run the [demo shop](examples/demo-shop).

### Where things are

| Folder | What | Its own checks |
|---|---|---|
| `src/`, `test/` | The server: API and worker (NestJS) | From the repository root |
| `packages/node/` | The `@notifyhubjs/node` Node SDK | `npm install` and the scripts below, inside the folder |
| `packages/react/` | `@notifyhubjs/react`: `<Bell />`, `<Inbox />`, hooks | Same |
| `dashboard/` | The web dashboard (React, Vite, Tailwind), served at `/dashboard` | Same; see [docs/dashboard.md](docs/dashboard.md#development) |
| `examples/` | Demo shop, React inbox example, one-file inbox page | See each example's README |
| `docs/` | The guides | |

The [architecture overview](docs/architecture.md) explains how the pieces fit together.

## Before you open a pull request

Run the same checks CI runs. From the repository root:

```bash
npm run lint           # oxlint
npm run format:check   # Prettier (npm run format fixes it)
npm run typecheck
npm test               # unit tests
npm run test:e2e       # end-to-end tests: needs the Docker services (npm run infra:up)
```

Changed `packages/node`, `packages/react` or `dashboard`? Inside that folder also run
`npm run typecheck` and `npm test`. The SDKs also have integration tests
against a running server (`npm run test:integration`, see each package's
README); CI runs those for you.

### Tests

- A bug fix comes with a test that fails without the fix.
- New behaviour comes with tests. Unit tests sit next to the code
  (`*.spec.ts`), end-to-end tests are in `test/`.
- If something can't reasonably be tested, say why in the pull request.

### Docs

**Every change that affects how NotifyHub is installed, configured or called
updates the docs in the same pull request.** A new `.env` setting goes into
[docs/configuration.md](docs/configuration.md) and `.env.example`; a new or
changed endpoint into the matching guide. The full list is in
[docs/README.md](docs/README.md#keeping-these-docs-up-to-date).

### Dependencies

Add a dependency only when it clearly pays for itself, and say why in the
pull request. Use a release that's **at least 14 days old**, so a broken or
compromised release has time to be noticed first.

## Commits and pull requests

- **Branch** from `main` with a short name: `fix/inbox-unread-count`,
  `feat/ses-provider`, `docs/scaling-guide`.
- **Commit messages:** a short subject in the imperative, written in plain
  English (`Add an Amazon SES email provider`, `Fix the unread count after
  mark-all-read`), then a blank line and a body that explains **why**, not just
  what. Several small commits that each do one thing are better than one big
  one.
- **Pull requests:** one topic per pull request. Fill in the template: what
  changed and why, how you tested it, which docs you updated. Link the issue
  it closes (`Closes #123`).
- CI must be green, and a maintainer reviews every pull request before it's
  merged.

## Code style

Prettier and oxlint settle most of it. Beyond that:

- TypeScript, strict. Avoid `any`.
- Comments explain **why** something is done, not what the code already says.
- Errors that reach API clients say what went wrong and how to fix it.
- Never log or return secrets (API keys, passwords, provider credentials).

## License

NotifyHub is [MIT licensed](LICENSE). By contributing, you agree that your
contributions are licensed under the same license.
