import { useState, type FormEvent } from 'react';
import { Link, useLocation, useNavigate } from 'react-router';
import { Alert } from '../components/Alert';
import { AuthLayout } from '../components/AuthLayout';
import { Button } from '../components/Button';
import { TextField } from '../components/TextField';
import { api } from '../lib/api';
import type { MessageResponse } from '../lib/types';
import type { LoginPageState } from './LoginPage';

export function VerifyEmailPage() {
  const navigate = useNavigate();
  const passed = (useLocation().state ?? {}) as {
    email?: string;
    justSignedUp?: boolean;
  };

  const [email, setEmail] = useState(passed.email ?? '');
  const [otp, setOtp] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(
    passed.justSignedUp
      ? 'Account created. We emailed you a 6-digit code.'
      : passed.email
        ? 'Your email isn’t verified yet. Enter the 6-digit code we emailed you.'
        : null,
  );
  const [submitting, setSubmitting] = useState(false);
  const [resending, setResending] = useState(false);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      const res = await api<MessageResponse>('/v1/auth/verify-email', {
        method: 'POST',
        body: { email, otp },
      });
      const state: LoginPageState = { email, message: res.message };
      navigate('/login', { replace: true, state });
    } catch (err) {
      setSubmitting(false);
      setError(err instanceof Error ? err.message : String(err));
    }
  }

  async function onResend() {
    setError(null);
    setInfo(null);
    setResending(true);
    try {
      const res = await api<MessageResponse>('/v1/auth/resend-otp', {
        method: 'POST',
        body: { email },
      });
      setInfo(res.message);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setResending(false);
    }
  }

  return (
    <AuthLayout
      title="Verify your email"
      footer={
        <Link
          to="/login"
          className="font-medium text-indigo-600 hover:text-indigo-500"
        >
          Back to log in
        </Link>
      }
    >
      <form onSubmit={onSubmit} className="space-y-4">
        {info && !error && <Alert tone="info">{info}</Alert>}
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
          label="Verification code"
          inputMode="numeric"
          autoComplete="one-time-code"
          required
          pattern="\d{6}"
          maxLength={6}
          placeholder="123456"
          value={otp}
          onChange={(e) => setOtp(e.target.value.replace(/\D/g, ''))}
        />
        <Button
          type="submit"
          className="w-full"
          loading={submitting}
          loadingText="Verifying…"
        >
          Verify email
        </Button>
        <div className="text-center">
          <Button
            variant="link"
            onClick={onResend}
            disabled={!email}
            loading={resending}
            loadingText="Sending…"
          >
            Send a new code
          </Button>
        </div>
      </form>
    </AuthLayout>
  );
}
