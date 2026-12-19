import type { ReactNode } from 'react';
import { useAccount } from '../auth/AuthContext';
import { CopyButton } from '../components/CopyButton';

const DOCS_URL = 'https://github.com/imanali2237/notifyhub/tree/main/docs';

/** The Node SDK quick start (packages/node/README.md), pointed at this server. */
function sendExample(baseUrl: string) {
  return `import { NotifyHub } from '@notifyhubjs/node';

const nh = new NotifyHub({
  apiKey: process.env.NOTIFYHUB_API_KEY!,
  baseUrl: '${baseUrl}',
});

await nh.email.send({
  to: { subscriberId: 'user_123', email: 'sara@example.com', name: 'Sara' },
  payload: { orderId: 'A42' },
  subject: 'Order {{orderId}} shipped',
  html: '<p>Hi {{subscriber.name}}, order <b>{{orderId}}</b> is on its way.</p>',
});`;
}

export function OverviewPage() {
  const { user, tenant } = useAccount();
  const example = sendExample(window.location.origin);

  return (
    <div className="space-y-8">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">
          Welcome{user.name ? `, ${user.name}` : ''}
        </h1>
        <p className="mt-1 text-sm text-slate-600">
          Send email and in-app notifications from your own server.
        </p>
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        <Card title="Your account">
          <dl className="space-y-3 text-sm">
            <Row label="Organization">{tenant.name}</Row>
            <Row label="Email">
              <span className="break-all">{user.email}</span>
            </Row>
            <Row label="Tenant ID">
              <span className="flex items-center gap-1">
                <code className="truncate font-mono text-xs">{tenant.id}</code>
                <CopyButton value={tenant.id} />
              </span>
            </Row>
          </dl>
        </Card>

        <Card title="Send your first notification" className="lg:col-span-2">
          <ol className="list-decimal space-y-2 pl-5 text-sm text-slate-700">
            <li>
              Create an API key in the{' '}
              <ExternalLink href="/docs">API docs</ExternalLink> (
              <code className="text-xs">POST /v1/api-keys</code>, logged in with
              your account).
            </li>
            <li>
              Install the SDK:{' '}
              <code className="rounded bg-slate-100 px-1.5 py-0.5 text-xs">
                npm install @notifyhubjs/node
              </code>
            </li>
            <li>Trigger a notification from your backend:</li>
          </ol>
          <div className="relative mt-3">
            <pre className="overflow-x-auto rounded-lg bg-slate-900 p-4 text-xs leading-relaxed text-slate-100">
              {example}
            </pre>
            <div className="absolute top-2 right-2 rounded bg-white">
              <CopyButton value={example} />
            </div>
          </div>
        </Card>
      </div>

      <Card title="Useful links">
        <ul className="grid grid-cols-1 gap-3 text-sm sm:grid-cols-3">
          <li>
            <ExternalLink href="/docs">API docs</ExternalLink>
            <p className="text-slate-500">
              Every route, try them in the browser.
            </p>
          </li>
          <li>
            <ExternalLink href="/queues">Queue dashboard</ExternalLink>
            <p className="text-slate-500">Jobs waiting, retrying and failed.</p>
          </li>
          <li>
            <ExternalLink href={DOCS_URL}>Documentation</ExternalLink>
            <p className="text-slate-500">
              Guides for setup, sending and scaling.
            </p>
          </li>
        </ul>
      </Card>
    </div>
  );
}

function Card({
  title,
  children,
  className = '',
}: {
  title: string;
  children: ReactNode;
  className?: string;
}) {
  return (
    <section
      className={`rounded-xl bg-white p-6 shadow-xs ring-1 ring-slate-200 ${className}`}
    >
      <h2 className="mb-4 text-sm font-semibold text-slate-900">{title}</h2>
      {children}
    </section>
  );
}

function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div>
      <dt className="text-xs text-slate-500">{label}</dt>
      <dd className="mt-0.5 font-medium text-slate-900">{children}</dd>
    </div>
  );
}

function ExternalLink({
  href,
  children,
}: {
  href: string;
  children: ReactNode;
}) {
  return (
    <a
      href={href}
      target="_blank"
      rel="noreferrer"
      className="font-medium text-indigo-600 hover:text-indigo-500"
    >
      {children}
    </a>
  );
}
