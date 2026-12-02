import { act, render, screen, waitFor, within } from '@testing-library/react';
import { userEvent } from '@testing-library/user-event';
import type { ReactNode } from 'react';
import {
  Bell,
  Inbox,
  NotifyHubProvider,
  useNotifications,
  useUnreadCount,
} from '../src/index.js';
import { FakeSocket, fakeServer, message } from './helpers.js';

// The provider creates real InboxClients; give them fake sockets.
const sockets: FakeSocket[] = [];
vi.mock('socket.io-client', () => ({
  io: (
    url: string,
    options: { auth: (cb: (d: { token: string }) => void) => void },
  ) => {
    const s = new FakeSocket(url, options.auth);
    sockets.push(s);
    return s;
  },
}));

let server: ReturnType<typeof fakeServer>;
let page: {
  messages: ReturnType<typeof message>[];
  unreadCount: number;
  nextCursor: string | null;
};

beforeEach(() => {
  sockets.length = 0;
  document.head.innerHTML = '';
  page = {
    messages: [
      message('m1', { actionUrl: '/orders/A42' }),
      message('m2', {
        title: null,
        read: true,
        readAt: new Date().toISOString(),
      }),
    ],
    unreadCount: 1,
    nextCursor: null,
  };
  server = fakeServer({
    'GET /v1/inbox/messages': () => ({ body: page }),
    'POST /v1/inbox/messages/:id/read': () => ({ body: {} }),
    'POST /v1/inbox/read-all': () => ({ body: { updated: 1, unreadCount: 0 } }),
  });
  vi.stubGlobal('fetch', server.fetch);
});
afterEach(() => vi.unstubAllGlobals());

const getToken = vi.fn(async () => 'subscriber-token');
const wrap = (
  ui: ReactNode,
  props: Partial<Parameters<typeof NotifyHubProvider>[0]> = {},
) =>
  render(
    <NotifyHubProvider
      baseUrl="https://notify.example.com"
      getToken={getToken}
      {...props}
    >
      {ui}
    </NotifyHubProvider>,
  );

const bellButton = () => screen.getByRole('button', { name: /^Notifications/ });

describe('<Bell />', () => {
  it('shows the unread count, and its accessible name includes it', async () => {
    wrap(<Bell />);
    await waitFor(() =>
      expect(bellButton()).toHaveAccessibleName('Notifications, 1 unread'),
    );
    expect(bellButton()).toHaveTextContent('1');
    expect(bellButton()).toHaveAttribute('aria-expanded', 'false');
  });

  it('the badge goes up live when a notification arrives', async () => {
    wrap(<Bell />);
    await waitFor(() => expect(bellButton()).toHaveTextContent('1'));
    act(() =>
      sockets[0].emit('notification', {
        message: message('m0'),
        unreadCount: 2,
      }),
    );
    expect(bellButton()).toHaveAccessibleName('Notifications, 2 unread');
    act(() => sockets[0].emit('unread_count', { unreadCount: 150 }));
    expect(bellButton()).toHaveTextContent('99+');
  });

  it('no badge when everything is read', async () => {
    page.unreadCount = 0;
    wrap(<Bell />);
    await waitFor(() => expect(server.calls.length).toBe(1));
    expect(bellButton()).toHaveAccessibleName('Notifications');
    expect(bellButton().querySelector('.nh-badge')).toBeNull();
  });

  it('opens the inbox; Escape closes it and focus returns to the bell', async () => {
    const user = userEvent.setup();
    wrap(<Bell />);
    await user.click(bellButton());
    expect(bellButton()).toHaveAttribute('aria-expanded', 'true');
    const dialog = screen.getByRole('dialog', { name: 'Notifications' });
    expect(bellButton()).toHaveAttribute('aria-controls', dialog.id);
    expect(
      within(dialog).getByRole('region', { name: 'Notifications' }),
    ).toHaveFocus();

    await user.keyboard('{Escape}');
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(bellButton()).toHaveFocus();
  });

  it('a click outside closes it', async () => {
    const user = userEvent.setup();
    wrap(
      <>
        <Bell />
        <p>elsewhere</p>
      </>,
    );
    await user.click(bellButton());
    await user.click(screen.getByText('elsewhere'));
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('clicking a message marks it read, calls onNotificationClick and closes', async () => {
    const user = userEvent.setup();
    const onClick = vi.fn();
    wrap(<Bell onNotificationClick={onClick} />);
    await user.click(bellButton());
    await user.click(await screen.findByRole('button', { name: /Title m1/ }));

    expect(onClick).toHaveBeenCalledWith(expect.objectContaining({ id: 'm1' }));
    expect(server.calls.at(-1)).toMatchObject({
      method: 'POST',
      path: '/v1/inbox/messages/m1/read',
    });
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(bellButton()).toHaveAccessibleName('Notifications');
  });
});

describe('<Inbox />', () => {
  it('lists messages: unread marked for screen readers, relative time, plain-text body', async () => {
    page.messages[0].body = '<img src=x onerror=alert(1)>';
    wrap(<Inbox />);
    const unread = await screen.findByRole('button', {
      name: /Unread: Title m1/,
    });
    expect(unread).toHaveAttribute('data-unread', 'true');
    expect(unread).toHaveTextContent('<img src=x onerror=alert(1)>');
    expect(unread.querySelector('img')).toBeNull();
    expect(unread.querySelector('time')).toHaveTextContent('1 minute ago');

    const read = screen.getByRole('button', { name: /Body m2/ });
    expect(read).toHaveAttribute('data-unread', 'false');
    expect(read).not.toHaveAccessibleName(/Unread/);
  });

  it('mark all as read (disabled when nothing is unread)', async () => {
    const user = userEvent.setup();
    wrap(<Inbox />);
    const button = await screen.findByRole('button', {
      name: 'Mark all as read',
    });
    await waitFor(() => expect(button).toBeEnabled());
    await user.click(button);
    expect(server.calls.at(-1)).toMatchObject({
      method: 'POST',
      path: '/v1/inbox/read-all',
    });
    expect(button).toBeDisabled();
    expect(screen.queryByRole('button', { name: /Unread:/ })).toBeNull();
  });

  it('empty state', async () => {
    page = { messages: [], unreadCount: 0, nextCursor: null };
    wrap(<Inbox emptyText="Nothing here" />);
    expect(await screen.findByText('Nothing here')).toBeInTheDocument();
  });

  it('loading, then an error with a working retry', async () => {
    const user = userEvent.setup();
    let fail = true;
    server = fakeServer({
      'GET /v1/inbox/messages': () =>
        fail ? { status: 500, body: {} } : { body: page },
    });
    vi.stubGlobal('fetch', server.fetch);
    wrap(<Inbox />);
    expect(screen.getByRole('status')).toHaveTextContent('Loading…');
    const alert = await screen.findByRole('alert');
    fail = false;
    await user.click(within(alert).getByRole('button', { name: 'Try again' }));
    expect(
      await screen.findByRole('button', { name: /Title m1/ }),
    ).toBeInTheDocument();
  });

  it('load more', async () => {
    const user = userEvent.setup();
    server = fakeServer({
      'GET /v1/inbox/messages': (url) =>
        url.searchParams.get('before')
          ? {
              body: {
                messages: [message('m9')],
                unreadCount: 1,
                nextCursor: null,
              },
            }
          : { body: { ...page, nextCursor: 'm2' } },
    });
    vi.stubGlobal('fetch', server.fetch);
    wrap(<Inbox />);
    await user.click(await screen.findByRole('button', { name: 'Load more' }));
    expect(
      await screen.findByRole('button', { name: /Title m9/ }),
    ).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Load more' })).toBeNull();
  });

  it('without onNotificationClick, a safe actionUrl is opened', async () => {
    const user = userEvent.setup();
    const assign = vi.fn();
    vi.stubGlobal('location', { ...window.location, assign });
    wrap(<Inbox />);
    await user.click(await screen.findByRole('button', { name: /Title m1/ }));
    expect(assign).toHaveBeenCalledWith('/orders/A42');
  });

  it('an unsafe actionUrl is never opened', async () => {
    const user = userEvent.setup();
    const assign = vi.fn();
    vi.stubGlobal('location', { ...window.location, assign });
    page.messages[0].actionUrl = 'javascript:alert(1)';
    wrap(<Inbox />);
    await user.click(await screen.findByRole('button', { name: /Title m1/ }));
    expect(assign).not.toHaveBeenCalled();
  });

  it('theme is set on the root (auto by default)', async () => {
    const { unmount } = wrap(<Inbox />);
    expect(screen.getByRole('region')).toHaveAttribute('data-nh-theme', 'auto');
    unmount();
    wrap(<Inbox />, { theme: 'dark' });
    expect(screen.getByRole('region')).toHaveAttribute('data-nh-theme', 'dark');
  });
});

describe('rendering cost', () => {
  it('only messages that changed re-render', async () => {
    wrap(<Inbox onNotificationClick={() => {}} />);
    await screen.findByRole('button', { name: /Body m1/ });
    // Each rendered message formats its date once (the time's tooltip).
    const renders = vi.spyOn(Date.prototype, 'toLocaleString');

    // A new unread count alone re-renders no message.
    act(() => sockets[0].emit('unread_count', { unreadCount: 5 }));
    expect(renders).not.toHaveBeenCalled();

    // A new message renders only itself.
    act(() =>
      sockets[0].emit('notification', {
        message: message('m0'),
        unreadCount: 6,
      }),
    );
    expect(renders).toHaveBeenCalledTimes(1);
    renders.mockRestore();
  });
});

describe('provider and hooks', () => {
  it('injects the default styles once, unless turned off', async () => {
    const { unmount } = wrap(<Bell />);
    wrap(<Bell />);
    expect(
      document.head.querySelectorAll('#notifyhub-react-styles'),
    ).toHaveLength(1);
    unmount();
    document.head.innerHTML = '';
    wrap(<Bell />, { injectStyles: false });
    expect(document.getElementById('notifyhub-react-styles')).toBeNull();
  });

  it('useNotifications / useUnreadCount for a custom UI', async () => {
    function Custom() {
      const { messages, markRead } = useNotifications();
      const unread = useUnreadCount();
      return (
        <div>
          <span data-testid="count">{unread}</span>
          {messages.map((m) => (
            <button key={m.id} onClick={() => void markRead(m.id)}>
              {m.body}
            </button>
          ))}
        </div>
      );
    }
    const user = userEvent.setup();
    wrap(<Custom />);
    await user.click(await screen.findByRole('button', { name: 'Body m1' }));
    expect(screen.getByTestId('count')).toHaveTextContent('0');
  });

  it('useNotifications returns the same object until the state changes', async () => {
    const results: ReturnType<typeof useNotifications>[] = [];
    function Probe({ n }: { n: number }) {
      results.push(useNotifications());
      return <span data-testid="n">{n}</span>;
    }
    const { rerender } = wrap(<Probe n={1} />);
    await waitFor(() => expect(results.at(-1)?.status).toBe('ready'));
    const before = results.at(-1);
    rerender(
      <NotifyHubProvider
        baseUrl="https://notify.example.com"
        getToken={getToken}
      >
        <Probe n={2} />
      </NotifyHubProvider>,
    );
    expect(screen.getByTestId('n')).toHaveTextContent('2');
    expect(results.at(-1)).toBe(before);
  });

  it('hooks outside the provider throw a clear error', () => {
    const Lonely = () => <>{useUnreadCount()}</>;
    vi.spyOn(console, 'error').mockImplementation(() => {});
    expect(() => render(<Lonely />)).toThrow(/inside <NotifyHubProvider>/);
  });

  it('unmounting disconnects; a changed getToken does not reconnect', async () => {
    const { rerender, unmount } = wrap(<Bell />);
    await waitFor(() => expect(sockets).toHaveLength(1));
    rerender(
      <NotifyHubProvider
        baseUrl="https://notify.example.com"
        getToken={async () => 'other'}
      >
        <Bell />
      </NotifyHubProvider>,
    );
    expect(sockets).toHaveLength(1);
    const disconnect = vi.spyOn(sockets[0], 'disconnect');
    unmount();
    expect(disconnect).toHaveBeenCalled();
  });
});
