import { useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router';
import { useAuth } from '../auth/AuthContext';
import { Alert } from '../components/Alert';
import { AuthLayout } from '../components/AuthLayout';
import { Button } from '../components/Button';
import { PasswordStrength } from '../components/PasswordStrength';
import { Spinner } from '../components/Spinner';
import { TextField } from '../components/TextField';
import { api } from '../lib/api';
import { PASSWORD_MAX_LENGTH, PASSWORD_MIN_LENGTH } from '../lib/password';
import type { SignupResponse } from '../lib/types';
import { useAuthConfig } from '../lib/useAuthConfig';

const loginLink = (
  <Link
    to="/login"
    className="font-medium text-indigo-600 hover:text-indigo-500"
  >
    Log in
  </Link>
);

export function SignupPage() {
  const { login } = useAuth();
  const config = useAuthConfig();
  const navigate = useNavigate();

  const [form, setForm] = useState({
    name: '',
    tenantName: '',
    email: '',
    password: '',
    setupCode: '',
  });
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const set =
    (key: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement>) =>
      setForm((f) => ({ ...f, [key]: e.target.value }));

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      await api<SignupResponse>('/v1/auth/signup', {
        method: 'POST',
        body: {
          ...form,
          name: form.name.trim() || undefined,
          setupCode: config?.setupCodeRequired ? form.setupCode : undefined,
        },
      });
      if (config?.emailVerificationRequired) {
        navigate('/verify-email', {
          state: { email: form.email, justSignedUp: true },
        });
      } else {
        await login(form.email, form.password);
        navigate('/', { replace: true });
      }
    } catch (err) {
      setSubmitting(false);
      setError(err instanceof Error ? err.message : String(err));
    }
  }

  if (!config) {
    return (
      <AuthLayout title="Create your account">
        <div className="flex justify-center py-6">
          <Spinner />
        </div>
      </AuthLayout>
    );
  }

  if (!config.signupOpen) {
    return (
      <AuthLayout
        title="Signup is closed"
        footer={<>Already have an account? {loginLink}</>}
      >
        <p className="text-sm text-slate-600">
          New accounts can't be created on this server. Ask its administrator
          for access.
        </p>
      </AuthLayout>
    );
  }

  return (
    <AuthLayout
      title={
        config.setupRequired
          ? 'Create the admin account'
          : 'Create your account'
      }
      subtitle={
        config.setupRequired
          ? 'The first account on this server. It owns your organization and its API keys.'
          : undefined
      }
      footer={<>Already have an account? {loginLink}</>}
    >
      <form onSubmit={onSubmit} className="space-y-4">
        {error && <Alert tone="error">{error}</Alert>}
        {config.setupCodeRequired && (
          <TextField
            label="Setup code"
            required
            autoComplete="off"
            spellCheck={false}
            maxLength={64}
            placeholder="XXXX-XXXX-XXXX-XXXX"
            value={form.setupCode}
            onChange={set('setupCode')}
            hint="Printed in the server's logs at startup: look for “setup code”."
          />
        )}
        <TextField
          label="Your name"
          autoComplete="name"
          maxLength={100}
          value={form.name}
          onChange={set('name')}
          hint="Optional."
        />
        <TextField
          label="Organization or app name"
          autoComplete="organization"
          required
          minLength={2}
          maxLength={100}
          value={form.tenantName}
          onChange={set('tenantName')}
        />
        <TextField
          label="Email"
          type="email"
          autoComplete="email"
          required
          maxLength={254}
          value={form.email}
          onChange={set('email')}
        />
        <TextField
          label="Password"
          type="password"
          autoComplete="new-password"
          required
          minLength={PASSWORD_MIN_LENGTH}
          maxLength={PASSWORD_MAX_LENGTH}
          value={form.password}
          onChange={set('password')}
        />
        <PasswordStrength password={form.password} />
        <Button
          type="submit"
          className="w-full"
          loading={submitting}
          loadingText="Creating account…"
        >
          Create account
        </Button>
      </form>
    </AuthLayout>
  );
}
