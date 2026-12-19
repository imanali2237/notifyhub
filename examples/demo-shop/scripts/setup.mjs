// One-time setup: gets a NotifyHub test API key and writes it to .env.
//
//   npm run setup
//
// Logs in to your NotifyHub account, or creates it if your server has none
// yet (the first account becomes the admin). For CI or scripts, pass the
// login as NOTIFYHUB_ADMIN_EMAIL and NOTIFYHUB_ADMIN_PASSWORD.
import { randomBytes } from 'node:crypto';
import { readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { createInterface } from 'node:readline/promises';
import { NotifyHub } from '@notifyhubjs/node';

const ENV_FILE = new URL('../.env', import.meta.url);
const env = readEnvFile();
const setting = (key, fallback) => process.env[key] ?? env[key] ?? fallback;
const url = trimTrailingSlashes(
  setting('NOTIFYHUB_URL', 'http://localhost:3000'),
);
const mailpitUrl = trimTrailingSlashes(
  setting('MAILPIT_URL', 'http://localhost:8025'),
);

async function main() {
  await checkServer();

  if (env.NOTIFYHUB_API_KEY && (await keyWorks(env.NOTIFYHUB_API_KEY))) {
    console.log(
      '✓ .env already has a working API key. Start the shop with: npm run dev',
    );
    return;
  }

  const { email, password } = await askLogin();
  const accessToken = await loginOrSignup(email, password);

  const key = await api('POST', '/v1/api-keys', {
    token: accessToken,
    body: { name: 'demo-shop', environment: 'test' },
  });
  writeEnv({ NOTIFYHUB_URL: url, NOTIFYHUB_API_KEY: key.key });
  console.log(`✓ Created a test API key (${key.prefix}…) and saved it to .env`);
  console.log('  Start the shop with: npm run dev');
}

async function checkServer() {
  const health = await fetch(`${url}/health`).catch(() => null);
  if (!health) {
    fail(
      `Can't reach NotifyHub at ${url}.\n` +
        '  Start it first: in the repository root, run `npm run dev` (see docs/getting-started.md).',
    );
  }
  if (!health.ok)
    fail(`NotifyHub at ${url} is up, but not healthy: ${await health.text()}`);
}

async function keyWorks(apiKey) {
  try {
    await new NotifyHub({
      apiKey,
      baseUrl: url,
      maxRetries: 0,
    }).apiKeys.current();
    return true;
  } catch {
    return false;
  }
}

/** Logs in; if the account doesn't exist yet, creates it first. */
async function loginOrSignup(email, password) {
  const login = () =>
    api('POST', '/v1/auth/login', {
      body: { email, password },
      allow: [401, 403],
    });

  let session = await login();
  if (session.status === 401) {
    const signup = await api('POST', '/v1/auth/signup', {
      body: { email, password, name: 'Demo admin', tenantName: 'Demo Shop' },
      allow: [403, 409],
    });
    if (signup.status === 409)
      fail('That account exists, but the password is wrong.');
    if (signup.status === 403) {
      fail(
        'No account with this email, and this server only allows the first account to sign up\n' +
          '  (SIGNUP_ENABLED=false). Use the email and password of your existing NotifyHub account.',
      );
    }
    console.log(`✓ Created the NotifyHub account ${email}`);
    session = await login();
  }
  if (session.status === 401) fail('Wrong email or password.');
  if (session.status === 403) {
    // EMAIL_VERIFICATION_REQUIRED=true: confirm the emailed 6-digit code first.
    await verifyEmail(email);
    session = await login();
  }
  if (!session.accessToken) fail(`Could not log in: ${session.message}`);
  return session.accessToken;
}

/** Confirms the account's email with the code NotifyHub sent (read from Mailpit if possible). */
async function verifyEmail(email) {
  let otp = await codeFromMailpit(email);
  if (otp)
    console.log(`✓ Read the verification code from Mailpit (${mailpitUrl})`);
  else if (process.stdin.isTTY) {
    const rl = createInterface({
      input: process.stdin,
      output: process.stdout,
    });
    otp = (
      await rl.question(`  Verification code (emailed to ${email}): `)
    ).trim();
    rl.close();
  } else {
    fail(
      `${email} isn't verified yet: confirm it (POST /v1/auth/verify-email), then run setup again.`,
    );
  }

  let result = await api('POST', '/v1/auth/verify-email', {
    body: { email, otp },
    allow: [400],
  });
  if (result.status === 400) {
    // The code expired or was used: ask for a new one and read that.
    await api('POST', '/v1/auth/resend-otp', { body: { email }, allow: [429] });
    otp = await codeFromMailpit(email);
    result =
      otp &&
      (await api('POST', '/v1/auth/verify-email', { body: { email, otp } }));
    if (!result) fail('Invalid or expired verification code. Run setup again.');
  }
  console.log(`✓ Verified ${email}`);
}

/** The newest verification code sent to `email`, from Mailpit's API. */
async function codeFromMailpit(email) {
  const query = encodeURIComponent(`to:"${email}" subject:"verification code"`);
  const res = await fetch(
    `${mailpitUrl}/api/v1/search?query=${query}&limit=1`,
  ).catch(() => null);
  if (!res?.ok) return undefined;
  const subject = (await res.json()).messages?.[0]?.Subject ?? '';
  return subject.match(/\b(\d{6})\b/)?.[1]; // "123456 is your NotifyHub verification code"
}

/** Calls the NotifyHub API. Statuses in `allow` are returned instead of failing. */
async function api(method, path, { token, body, allow = [] } = {}) {
  const res = await fetch(`${url}${path}`, {
    method,
    headers: {
      'content-type': 'application/json',
      ...(token && { authorization: `Bearer ${token}` }),
    },
    body: body && JSON.stringify(body),
  });
  const data = await res.json().catch(() => ({}));
  if (allow.includes(res.status)) return { ...data, status: res.status };
  if (!res.ok) {
    const message = [data.message].flat().join('; ') || res.statusText;
    fail(`${method} ${path} failed (${res.status}): ${message}`);
  }
  return data;
}

async function askLogin() {
  const { NOTIFYHUB_ADMIN_EMAIL: email, NOTIFYHUB_ADMIN_PASSWORD: password } =
    process.env;
  if (email && password) return { email, password };
  if (!process.stdin.isTTY) {
    fail(
      'Set NOTIFYHUB_ADMIN_EMAIL and NOTIFYHUB_ADMIN_PASSWORD, or run this in a terminal.',
    );
  }

  console.log(
    `Log in to NotifyHub at ${url} (a new account is created if your server has none):`,
  );
  const rl = createInterface({ input: process.stdin, output: process.stdout });
  const answer = (await rl.question('  Email: ')).trim();
  rl.close();
  return {
    email: answer,
    password: await askHidden('  Password (10+ characters): '),
  };
}

/** Reads a line without showing what's typed. */
function askHidden(prompt) {
  return new Promise((resolve) => {
    const { stdin, stdout } = process;
    let value = '';
    stdout.write(prompt);
    stdin.setRawMode(true);
    stdin.resume();
    stdin.setEncoding('utf8');
    const onData = (chars) => {
      for (const ch of chars) {
        if (ch === '\r' || ch === '\n') {
          stdin.setRawMode(false);
          stdin.pause();
          stdin.off('data', onData);
          stdout.write('\n');
          return resolve(value);
        }
        if (ch === '\u0003') process.exit(130); // Ctrl+C
        if (ch === '\u007f' || ch === '\b') value = value.slice(0, -1);
        else value += ch;
      }
    };
    stdin.on('data', onData);
  });
}

function readEnvText() {
  try {
    return readFileSync(ENV_FILE, 'utf8');
  } catch (err) {
    if (err.code === 'ENOENT') return '';
    throw err;
  }
}

function readEnvFile() {
  return Object.fromEntries(
    readEnvText()
      .split('\n')
      .map((line) => line.match(/^\s*([A-Z_]+)\s*=\s*(.*?)\s*$/))
      .filter(Boolean)
      .map(([, key, value]) => [key, value]),
  );
}

/** Sets these keys in .env, keeping every other line. Readable by you only. */
function writeEnv(values) {
  const text = readEnvText().trimEnd();
  const lines = text ? text.split('\n') : [];
  for (const [key, value] of Object.entries(values)) {
    const i = lines.findIndex((line) => line.startsWith(`${key}=`));
    if (i >= 0) lines[i] = `${key}=${value}`;
    else lines.push(`${key}=${value}`);
  }
  // Write a new private file and rename it over .env in one step: .env is
  // never half-written, an existing .env that others could read becomes
  // private, and a file or link put in its place is replaced, not followed.
  // 'wx' refuses to reuse an existing temporary file.
  const tmp = new URL(
    `../.env.${randomBytes(6).toString('hex')}.tmp`,
    import.meta.url,
  );
  try {
    writeFileSync(tmp, `${lines.join('\n')}\n`, { mode: 0o600, flag: 'wx' });
    renameSync(tmp, ENV_FILE);
  } catch (err) {
    rmSync(tmp, { force: true });
    throw err;
  }
}

/** Drops trailing slashes. A loop, not /\/+$/: no slow cases on odd input. */
function trimTrailingSlashes(value) {
  let end = value.length;
  while (end > 0 && value[end - 1] === '/') end--;
  return value.slice(0, end);
}

function fail(message) {
  console.error(`✗ ${message}`);
  process.exit(1);
}

await main();
