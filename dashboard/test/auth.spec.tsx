import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { ACCOUNT, CONFIG, mockApi, renderApp, SESSION } from './helpers';

const body = (init: RequestInit) =>
  JSON.parse(String(init.body)) as Record<string, unknown>;
const call = (api: ReturnType<typeof mockApi>, path: string) =>
  api.mock.calls.find(([url]) => url === path);

async function fillLogin(email: string, password: string) {
  await userEvent.type(await screen.findByLabelText('Email'), email);
  await userEvent.type(screen.getByLabelText('Password'), password);
  await userEvent.click(screen.getByRole('button', { name: 'Log in' }));
}

describe('login', () => {
  it('logs in with a session cookie and shows the overview', async () => {
    const api = mockApi({
      'GET /v1/auth/config': { body: CONFIG },
      'POST /v1/auth/session': { body: SESSION },
    });
    renderApp('/');

    await fillLogin('ali@myshop.com', 'correct-horse-battery');

    expect(
      await screen.findByRole('heading', { name: 'Welcome, Ali' }),
    ).toBeInTheDocument();
    const [, init] = call(api, '/v1/auth/session')!;
    expect(body(init!)).toEqual({
      email: 'ali@myshop.com',
      password: 'correct-horse-battery',
    });
    // Nothing about the session is stored where page scripts could read it.
    expect(localStorage.length).toBe(0);
  });

  it('sends the CSRF header and the cookie with every request', async () => {
    const api = mockApi({ 'GET /v1/auth/me': { body: ACCOUNT } });
    renderApp('/');
    await screen.findByRole('heading', { name: 'Welcome, Ali' });

    const [, init] = call(api, '/v1/auth/me')!;
    expect(init!.credentials).toBe('same-origin');
    expect((init!.headers as Record<string, string>)['X-NotifyHub-CSRF']).toBe(
      '1',
    );
  });

  it('shows the server error for a wrong password', async () => {
    mockApi({
      'GET /v1/auth/config': { body: CONFIG },
      'POST /v1/auth/session': {
        status: 401,
        body: { message: 'Invalid email or password' },
      },
    });
    renderApp('/login');

    await fillLogin('ali@myshop.com', 'wrong');

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Invalid email or password',
    );
  });

  it('sends an unverified user to the verify page', async () => {
    mockApi({
      'GET /v1/auth/config': { body: CONFIG },
      'POST /v1/auth/session': {
        status: 403,
        body: { message: 'Email not verified.' },
      },
    });
    renderApp('/login');

    await fillLogin('ali@myshop.com', 'correct-horse-battery');

    expect(
      await screen.findByRole('heading', { name: 'Verify your email' }),
    ).toBeInTheDocument();
    expect(screen.getByLabelText('Email')).toHaveValue('ali@myshop.com');
  });

  it('offers to create the admin account on a new server', async () => {
    mockApi({
      'GET /v1/auth/config': {
        body: { ...CONFIG, signupOpen: true, setupRequired: true },
      },
    });
    renderApp('/login');

    expect(
      await screen.findByText(/This server has no account yet/),
    ).toBeInTheDocument();
    expect(
      screen.getByRole('link', { name: 'Create the admin account' }),
    ).toBeInTheDocument();
  });

  it('says when the server is unreachable', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockRejectedValue(new TypeError('Failed to fetch')),
    );
    renderApp('/login');

    expect(
      await screen.findByText(/Could not reach the server/),
    ).toBeInTheDocument();
  });
});

describe('session', () => {
  it('restores an existing session (cookie) on load', async () => {
    mockApi({ 'GET /v1/auth/me': { body: ACCOUNT } });
    renderApp('/');

    expect(
      await screen.findByRole('heading', { name: 'Welcome, Ali' }),
    ).toBeInTheDocument();
  });

  it('without a session, shows the login page with no error', async () => {
    mockApi({ 'GET /v1/auth/config': { body: CONFIG } });
    renderApp('/');

    expect(
      await screen.findByRole('heading', { name: 'Log in to your dashboard' }),
    ).toBeInTheDocument();
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
  });

  it('log out ends the session on the server', async () => {
    const api = mockApi({
      'GET /v1/auth/me': { body: ACCOUNT },
      'GET /v1/auth/config': { body: CONFIG },
      'POST /v1/auth/logout': { body: { message: 'Logged out' } },
    });
    renderApp('/');

    await userEvent.click(
      await screen.findByRole('button', { name: 'Log out' }),
    );

    expect(
      await screen.findByRole('heading', { name: 'Log in to your dashboard' }),
    ).toBeInTheDocument();
    expect(call(api, '/v1/auth/logout')).toBeDefined();
  });
});

describe('account page', () => {
  it('changes the password, then asks to log in again', async () => {
    const api = mockApi({
      'GET /v1/auth/me': { body: ACCOUNT },
      'GET /v1/auth/config': { body: CONFIG },
      'POST /v1/auth/change-password': {
        body: { message: 'Password changed. Every session was logged out.' },
      },
    });
    renderApp('/account');

    await userEvent.type(
      await screen.findByLabelText('Current password'),
      'correct-horse-battery',
    );
    await userEvent.type(
      screen.getByLabelText('New password'),
      'Another-Long-Passphrase-7',
    );
    expect(screen.getByText('Strong')).toBeInTheDocument();
    await userEvent.click(
      screen.getByRole('button', { name: 'Change password' }),
    );

    expect(
      await screen.findByText(/Password changed. Every session was logged out/),
    ).toBeInTheDocument();
    expect(
      screen.getByRole('heading', { name: 'Log in to your dashboard' }),
    ).toBeInTheDocument();
    const [, init] = call(api, '/v1/auth/change-password')!;
    expect(body(init!)).toEqual({
      currentPassword: 'correct-horse-battery',
      newPassword: 'Another-Long-Passphrase-7',
    });
  });

  it('shows why a new password is refused', async () => {
    mockApi({
      'GET /v1/auth/me': { body: ACCOUNT },
      'POST /v1/auth/change-password': {
        status: 400,
        body: { message: 'This password is too common.' },
      },
    });
    renderApp('/account');

    await userEvent.type(
      await screen.findByLabelText('Current password'),
      'correct-horse-battery',
    );
    await userEvent.type(screen.getByLabelText('New password'), 'password1234');
    await userEvent.click(
      screen.getByRole('button', { name: 'Change password' }),
    );

    expect(await screen.findByRole('alert')).toHaveTextContent('too common');
  });

  it('logs out everywhere', async () => {
    mockApi({
      'GET /v1/auth/me': { body: ACCOUNT },
      'GET /v1/auth/config': { body: CONFIG },
      'POST /v1/auth/logout-all': { body: { message: 'ok' } },
    });
    renderApp('/account');

    await userEvent.click(
      await screen.findByRole('button', { name: 'Log out everywhere' }),
    );

    expect(
      await screen.findByText('You were logged out of every session.'),
    ).toBeInTheDocument();
  });

  it('an ended session (401) sends the user to log in', async () => {
    mockApi({
      'GET /v1/auth/me': { body: ACCOUNT },
      'GET /v1/auth/config': { body: CONFIG },
      'POST /v1/auth/logout-all': {
        status: 401,
        body: { message: 'Session ended. Log in again.' },
      },
    });
    renderApp('/account');

    await userEvent.click(
      await screen.findByRole('button', { name: 'Log out everywhere' }),
    );

    expect(await screen.findByText(/Your session ended/)).toBeInTheDocument();
  });
});

describe('signup', () => {
  async function fillSignup(password = 'correct-horse-battery') {
    await userEvent.type(
      await screen.findByLabelText('Organization or app name'),
      'MyShop',
    );
    await userEvent.type(screen.getByLabelText('Email'), 'ali@myshop.com');
    await userEvent.type(screen.getByLabelText('Password'), password);
  }

  it('creates the admin account and logs straight in', async () => {
    const api = mockApi({
      'GET /v1/auth/config': {
        body: { ...CONFIG, signupOpen: true, setupRequired: true },
      },
      'POST /v1/auth/signup': {
        status: 201,
        body: { ...ACCOUNT, message: 'Account created.' },
      },
      'POST /v1/auth/session': { body: SESSION },
    });
    renderApp('/signup');

    expect(
      await screen.findByRole('heading', { name: 'Create the admin account' }),
    ).toBeInTheDocument();
    expect(screen.queryByLabelText('Setup code')).not.toBeInTheDocument();
    await fillSignup();
    await userEvent.click(
      screen.getByRole('button', { name: 'Create account' }),
    );

    expect(
      await screen.findByRole('heading', { name: 'Welcome, Ali' }),
    ).toBeInTheDocument();
    const [, init] = call(api, '/v1/auth/signup')!;
    // An empty optional name is left out, not sent as "".
    expect(body(init!)).toEqual({
      tenantName: 'MyShop',
      email: 'ali@myshop.com',
      password: 'correct-horse-battery',
    });
  });

  it('asks for the setup code on a new production server', async () => {
    const api = mockApi({
      'GET /v1/auth/config': {
        body: {
          ...CONFIG,
          signupOpen: true,
          setupRequired: true,
          setupCodeRequired: true,
        },
      },
      'POST /v1/auth/signup': {
        status: 201,
        body: { ...ACCOUNT, message: 'Account created.' },
      },
      'POST /v1/auth/session': { body: SESSION },
    });
    renderApp('/signup');

    await userEvent.type(
      await screen.findByLabelText('Setup code'),
      '9F3A-41C2-7B0D-E5A8',
    );
    await fillSignup();
    await userEvent.click(
      screen.getByRole('button', { name: 'Create account' }),
    );

    await screen.findByRole('heading', { name: 'Welcome, Ali' });
    const [, init] = call(api, '/v1/auth/signup')!;
    expect(body(init!).setupCode).toBe('9F3A-41C2-7B0D-E5A8');
  });

  it('shows a strength hint while typing the password', async () => {
    mockApi({
      'GET /v1/auth/config': { body: { ...CONFIG, signupOpen: true } },
    });
    renderApp('/signup');

    await fillSignup('short');
    expect(screen.getByText('At least 10 characters')).toBeInTheDocument();
    await userEvent.type(screen.getByLabelText('Password'), '-but-longer');
    expect(screen.getByText('Good')).toBeInTheDocument();
  });

  it('asks for the emailed code when verification is required', async () => {
    mockApi({
      'GET /v1/auth/config': {
        body: { ...CONFIG, signupOpen: true, emailVerificationRequired: true },
      },
      'POST /v1/auth/signup': {
        status: 201,
        body: { ...ACCOUNT, message: 'Account created.' },
      },
    });
    renderApp('/signup');
    await fillSignup();
    await userEvent.click(
      screen.getByRole('button', { name: 'Create account' }),
    );

    expect(
      await screen.findByText(/We emailed you a 6-digit code/),
    ).toBeInTheDocument();
  });

  it('says so when signup is closed', async () => {
    mockApi({ 'GET /v1/auth/config': { body: CONFIG } });
    renderApp('/signup');

    expect(
      await screen.findByRole('heading', { name: 'Signup is closed' }),
    ).toBeInTheDocument();
  });
});

describe('verify email', () => {
  it('verifies the code and returns to login with the email filled in', async () => {
    const api = mockApi({
      'GET /v1/auth/config': { body: CONFIG },
      'POST /v1/auth/verify-email': {
        body: { message: 'Email verified. You can log in now.' },
      },
    });
    renderApp('/verify-email');

    await userEvent.type(
      await screen.findByLabelText('Email'),
      'ali@myshop.com',
    );
    await userEvent.type(screen.getByLabelText('Verification code'), '12a3456');
    await userEvent.click(screen.getByRole('button', { name: 'Verify email' }));

    expect(
      await screen.findByText('Email verified. You can log in now.'),
    ).toBeInTheDocument();
    expect(screen.getByLabelText('Email')).toHaveValue('ali@myshop.com');
    const [, init] = call(api, '/v1/auth/verify-email')!;
    // Non-digits are dropped as the user types.
    expect(body(init!)).toEqual({ email: 'ali@myshop.com', otp: '123456' });
  });

  it('sends a new code', async () => {
    mockApi({
      'POST /v1/auth/resend-otp': {
        body: { message: 'If the account exists, a new code was sent.' },
      },
    });
    renderApp('/verify-email');

    await userEvent.type(
      await screen.findByLabelText('Email'),
      'ali@myshop.com',
    );
    await userEvent.click(
      screen.getByRole('button', { name: 'Send a new code' }),
    );

    await waitFor(() =>
      expect(screen.getByRole('status')).toHaveTextContent(
        'If the account exists, a new code was sent.',
      ),
    );
  });
});
