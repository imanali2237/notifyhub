# Web dashboard

NotifyHub comes with a web dashboard. The API serves it, so there is nothing
extra to deploy: open **`http://<your-server>/dashboard`** (or just the
server's address, which redirects there).

> **Early version.** Today the dashboard covers accounts: creating the admin
> account, signing up, verifying your email, logging in and out, changing your
> password, and an overview with your account details and a quick start. API
> keys, notification logs, stats and provider status come next
> ([roadmap](#roadmap)). Until then, use the
> [API docs](getting-started.md#5-create-your-account) (`/docs`) for them.

## First run

On a new server with no account yet, the login page says so and links to
**Create the admin account**. The first account is the admin of your
installation. After that, signup closes unless `SIGNUP_ENABLED=true`
([configuration](configuration.md#accounts-and-login)).

**Setup code (production).** With `NODE_ENV=production` (the Docker setup),
the admin account can only be created with the setup code the API prints in
its logs at startup, so nobody who finds a fresh server first can claim it:

```bash
nh logs api | grep "setup code"     # see self-hosting.md for the nh alias
# … Create the admin account at … with the setup code: 76CE-DDAC-F665-B18F
```

Enter it on the signup page (case and dashes don't matter). The code stays the
same across restarts; set `SETUP_CODE` to choose your own. Once the admin
exists, the code is no longer used. In development no code is needed.

| Setting | What the dashboard does |
|---|---|
| `SIGNUP_ENABLED=false` (default) | Offers signup only while the server has no account |
| `SIGNUP_ENABLED=true` | Anyone who can open the dashboard can create an account |
| `EMAIL_VERIFICATION_REQUIRED=false` (default) | Logs you in right after signup |
| `EMAIL_VERIFICATION_REQUIRED=true` | Asks for the 6-digit code that was emailed to you, then you log in |

**Passwords** need at least 10 characters. A password that is among the most
common breached passwords, or contains your email address, is refused. A bar
under the field shows how strong it is while you type.

## Sessions

Your login lasts `JWT_EXPIRES_IN` (default 8 hours) and survives reloading the
page and closing the tab. When it ends, the dashboard asks you to log in again.

- **Log out** (top right) ends this session on the server: the session can't
  be used again, even by someone who copied it.
- **Account → Change password** needs your current password, then ends every
  session, on every device: log in again with the new one.
- **Account → Log out everywhere** ends every session of your account, for
  example after using a shared computer or losing a device.

## Turning it off

Set `DASHBOARD_ENABLED=false` to stop serving the dashboard (and the redirect
from `/`). The API keeps working; you can still use everything through the API.

## Security

- **The login is an httpOnly cookie** (`nh_session`, SameSite=Strict). Scripts
  on the page can't read it, so even an injected script couldn't steal your
  session. Nothing about the session is kept in local storage.
- **CSRF protection:** the server accepts the cookie only together with the
  `X-NotifyHub-CSRF` header. Browsers don't let other websites send that header
  with your cookie, and SameSite=Strict keeps the cookie off their requests.
- **Behind HTTPS** (the Caddy setup, with `TRUST_PROXY=true`), the cookie also
  gets the `Secure` flag, so it is never sent over plain HTTP. Always serve
  NotifyHub over HTTPS in production ([self-hosting](self-hosting.md#6-https)).
- **Sessions can be ended** on the server (log out, log out everywhere,
  password change), not just forgotten by the browser.
- The dashboard is served from the same address as the API, so it needs no
  `CORS_ORIGINS` setting, and the Content-Security-Policy only allows scripts
  from the server itself.
- Scripts and API clients keep using `POST /v1/auth/login` and an
  `Authorization: Bearer` header; those tokens can be ended the same way
  (`POST /v1/auth/logout`).

## Development

The dashboard is a React app (Vite, TypeScript, Tailwind CSS) in
[`dashboard/`](../dashboard), with its own `package.json`.

```bash
npm run dev               # the API and worker, as usual (port 3000)
npm run dashboard:dev     # the dashboard with hot reload: http://localhost:5175/dashboard/
```

The dev server forwards API calls (`/v1/...`) to `localhost:3000`, so the
dashboard talks to your local API just like in production.

To see the built dashboard on the API itself (`http://localhost:3000/dashboard`),
build it once: `npm run dashboard:build`. Without a build, the API logs
`Dashboard not built` and serves the API alone. The Docker image always builds it.

Checks, from `dashboard/`:

```bash
npm run typecheck
npm test
npm run build
```

## Roadmap

Tracked in [issue #23](https://github.com/imanali2237/notifyhub/issues/23):

- [x] Log in, sign up, verify email, log out
- [x] Secure sessions: httpOnly cookie, CSRF header, log out everywhere, change password, setup code, password rules
- [ ] API keys: create (shown once), list, revoke
- [ ] Notification logs with filters (status, channel, subscriber, date) and full status history
- [ ] Stats: sent and failed per channel
- [ ] Provider status (read-only; providers are configured in `.env`)
- [ ] Template editor with live preview
