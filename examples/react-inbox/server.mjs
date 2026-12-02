// The "your backend" part of the example: it holds the API key and gives the
// browser a subscriber token. A real app would use its own logged-in user.
import { createServer } from 'node:http';
import { NotifyHub, NotifyHubError } from 'notifyhub';

const { NOTIFYHUB_URL = 'http://localhost:3000', NOTIFYHUB_API_KEY } =
  process.env;
if (!NOTIFYHUB_API_KEY) {
  console.error('Set NOTIFYHUB_API_KEY (copy .env.example to .env)');
  process.exit(1);
}

const nh = new NotifyHub({ apiKey: NOTIFYHUB_API_KEY, baseUrl: NOTIFYHUB_URL });
const CURRENT_USER = 'demo-user'; // pretend this user is logged in
let count = 0;

const routes = {
  // The browser asks for a token for the logged-in user.
  'GET /api/inbox-token': () => nh.inbox.createToken(CURRENT_USER),

  // A button in the page sends a notification, as your app would on an event.
  'POST /api/send-test': () =>
    nh.inApp.send({
      to: { subscriberId: CURRENT_USER },
      title: `Order A${++count} shipped`,
      body: 'Your order is on its way and arrives tomorrow.',
      actionUrl: `/orders/A${count}`,
    }),

  // Tells the page where NotifyHub is.
  'GET /api/config': () => ({ notifyhubUrl: NOTIFYHUB_URL }),
};

// Listens on this machine only: anyone else on the network could otherwise
// get inbox tokens and send notifications with your API key.
createServer(async (req, res) => {
  const route = routes[`${req.method} ${req.url}`];
  res.setHeader('content-type', 'application/json');
  if (!route) return res.writeHead(404).end('{"message":"Not found"}');
  try {
    res.end(JSON.stringify(await route()));
  } catch (err) {
    const status = err instanceof NotifyHubError ? (err.status ?? 502) : 500;
    res.writeHead(status).end(JSON.stringify({ message: err.message }));
  }
}).listen(4000, '127.0.0.1', () =>
  console.log('Example backend on http://localhost:4000'),
);
