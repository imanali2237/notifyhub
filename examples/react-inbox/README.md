# NotifyHub React inbox example

A Vite + React page with a live notification bell (`notifyhub-react`), and a
tiny backend (`server.mjs`) that creates subscriber tokens and sends test
notifications with the Node SDK (`notifyhub`).

## Run it

You need a running NotifyHub with the in-app channel on (see
[Getting started](../../docs/getting-started.md)) and an API key.

```bash
# 1. Build the two packages this example links to
(cd ../../packages/node && npm install && npm run build)
(cd ../../packages/react && npm install && npm run build)

# 2. Configure and start
cd examples/react-inbox
npm install
cp .env.example .env      # set NOTIFYHUB_API_KEY (and NOTIFYHUB_URL if not localhost:3000)
npm run dev
```

Open http://localhost:5173 and press **Send me a test notification**: the
badge goes up live. Open the bell and click a message to mark it read. Open
a second tab to see both stay in sync.

`CORS_ORIGINS` on your NotifyHub server must allow `http://localhost:5173`
(the default `*` does).

## What's where

| File | Role |
|---|---|
| `server.mjs` | Your backend: holds the API key, `GET /api/inbox-token`, `POST /api/send-test` |
| `src/App.tsx` | `<NotifyHubProvider>`, `<Bell />` and `useNotifications()` |
| `vite.config.ts` | Proxies `/api` to `server.mjs` |
