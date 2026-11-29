import { render, screen, waitFor, within } from '@testing-library/react';
import { userEvent } from '@testing-library/user-event';
import { Bell, NotifyHubProvider, useNotifications } from '../src/index.js';

// Real components + real Socket.IO against a running NotifyHub (API + worker):
//   NOTIFYHUB_URL=http://localhost:3000 NOTIFYHUB_API_KEY=nh_test_... npm run test:integration
const baseUrl = process.env.NOTIFYHUB_URL ?? '';
const apiKey = process.env.NOTIFYHUB_API_KEY ?? '';

describe.runIf(baseUrl && apiKey)(
  'notifyhub-react against a running server',
  () => {
    const subscriberId = `react-it-${Date.now()}`;

    /** What your backend does: exchange the API key for a subscriber token. */
    const getToken = async () => {
      const res = await fetch(`${baseUrl}/v1/inbox/tokens`, {
        method: 'POST',
        headers: { 'x-api-key': apiKey, 'content-type': 'application/json' },
        body: JSON.stringify({ subscriberId }),
      });
      return (await res.json()) as { token: string; expiresAt: string };
    };

    const send = async (body: string) => {
      const res = await fetch(`${baseUrl}/v1/in-app/send`, {
        method: 'POST',
        headers: { 'x-api-key': apiKey, 'content-type': 'application/json' },
        body: JSON.stringify({ to: { subscriberId }, title: 'Live', body }),
      });
      expect(res.status).toBe(202);
    };

    function Connected({ id }: { id: string }) {
      const { connected } = useNotifications();
      return <span data-testid={id}>{connected ? 'live' : 'offline'}</span>;
    }

    it('the badge goes up live, and reading in one tab updates the other', async () => {
      const user = userEvent.setup();
      // Two "tabs" of the same user.
      render(
        <>
          <div data-testid="tab1">
            <NotifyHubProvider baseUrl={baseUrl} getToken={getToken}>
              <Bell />
              <Connected id="c1" />
            </NotifyHubProvider>
          </div>
          <div data-testid="tab2">
            <NotifyHubProvider baseUrl={baseUrl} getToken={getToken}>
              <Bell />
              <Connected id="c2" />
            </NotifyHubProvider>
          </div>
        </>,
      );
      const tab = (n: 1 | 2) => within(screen.getByTestId(`tab${n}`));
      const bell = (n: 1 | 2) =>
        tab(n).getByRole('button', { name: /^Notifications/ });

      await waitFor(
        () => {
          expect(screen.getByTestId('c1')).toHaveTextContent('live');
          expect(screen.getByTestId('c2')).toHaveTextContent('live');
        },
        { timeout: 10_000 },
      );
      expect(bell(1)).toHaveAccessibleName('Notifications');

      await send('First');
      await waitFor(
        () => expect(bell(1)).toHaveAccessibleName('Notifications, 1 unread'),
        { timeout: 10_000 },
      );
      await send('Second');
      await waitFor(
        () => {
          expect(bell(1)).toHaveAccessibleName('Notifications, 2 unread');
          expect(bell(2)).toHaveAccessibleName('Notifications, 2 unread');
        },
        { timeout: 10_000 },
      );

      // Tab 1: open, the live messages are listed; read one.
      await user.click(bell(1));
      await user.click(
        await tab(1).findByRole('button', { name: /Unread: Live Second/ }),
      );
      await waitFor(() =>
        expect(bell(1)).toHaveAccessibleName('Notifications, 1 unread'),
      );
      // Tab 2 hears about it over the WebSocket.
      await waitFor(
        () => expect(bell(2)).toHaveAccessibleName('Notifications, 1 unread'),
        { timeout: 10_000 },
      );

      // Tab 1: mark all read → both tabs at 0.
      await user.click(
        tab(1).getByRole('button', { name: 'Mark all as read' }),
      );
      await waitFor(
        () => {
          expect(bell(1)).toHaveAccessibleName('Notifications');
          expect(bell(2)).toHaveAccessibleName('Notifications');
        },
        { timeout: 10_000 },
      );

      // The server agrees.
      const { token } = await getToken();
      const count = await fetch(`${baseUrl}/v1/inbox/unread-count`, {
        headers: { authorization: `Bearer ${token}` },
      }).then((r) => r.json());
      expect(count).toEqual({ unreadCount: 0 });
    });
  },
);
