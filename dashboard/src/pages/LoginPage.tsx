import { useState, type FormEvent } from 'react';
import { Link, useLocation, useNavigate } from 'react-router';
import { useAuth } from '../auth/AuthContext';
import { Alert } from '../components/Alert';
import { AuthLayout } from '../components/AuthLayout';
import { Button } from '../components/Button';
import { TextField } from '../components/TextField';
import { ApiError } from '../lib/api';
import { useAuthConfig } from '../lib/useAuthConfig';

/** What other pages can pass when they send the user here. */
export interface LoginPageState {
  from?: string;
  email?: string;
  message?: string;
}

export function LoginPage() {
  const { state, login } = useAuth();
  const config = useAuthConfig();
  const navigate = useNavigate();
  const passed = (useLocation().state ?? {}) as LoginPageState;

  const [email, setEmail] = useState(passed.email ?? '');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      await login(email, password);
      navigate(passed.from ?? '/', { replace: true });
    } catch (err) {
      setSubmitting(false);
      // 403 = right password, but the email isn't verified yet.
      if (err instanceof ApiError && err.status === 403) {
        navigate('/verify-email', { state: { email } });
        return;
      }
      setError(err instanceof Error ? err.message : String(err));
    }
  }

  const notice = state.status === 'signedOut' ? state.notice : undefined;

  return (
    <AuthLayout
      title="Log in to your dashboard"
      footer={
        config?.signupOpen && (
          <>
            No account yet?{' '}
            <Link
              to="/signup"
              className="font-medium text-indigo-600 hover:text-indigo-500"
            >
              Create one
            </Link>
          </>
        )
      }
    >
      <form onSubmit={onSubmit} className="space-y-4">
        {config?.setupRequired && (
          <Alert tone="info">
            This server has no account yet.{' '}
            <Link to="/signup" className="font-semibold underline">
              Create the admin account
            </Link>{' '}
            to get started.
          </Alert>
        )}
        {passed.message && <Alert tone="success">{passed.message}</Alert>}
        {notice && !error && <Alert tone="info">{notice}</Alert>}
        {error && <Alert tone="error">{error}</Alert>}
        <TextField
          label="Email"
          type="email"
          autoComplete="email"
          required
          value={email}
          onChange={(e) => setEmail(e.target.value)}
        />
        <TextField
          label="Password"
          type="password"
          autoComplete="current-password"
          required
          value={password}
          onChange={(e) => setPassword(e.target.value)}
        />
        <Button
          type="submit"
          className="w-full"
          loading={submitting}
          loadingText="Logging in…"
        >
          Log in
        </Button>
      </form>
    </AuthLayout>
  );
}
