import { useState, type FormEvent, type ReactNode } from 'react';
import { useAccount, useAuth } from '../auth/AuthContext';
import { Alert } from '../components/Alert';
import { Button } from '../components/Button';
import { PasswordStrength } from '../components/PasswordStrength';
import { TextField } from '../components/TextField';
import { PASSWORD_MAX_LENGTH, PASSWORD_MIN_LENGTH } from '../lib/password';
import type { MessageResponse } from '../lib/types';

export function AccountPage() {
  const { user } = useAccount();

  return (
    <div className="max-w-2xl space-y-8">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Account</h1>
        <p className="mt-1 text-sm text-slate-600">
          Logged in as <span className="font-medium">{user.email}</span>
        </p>
      </div>
      <ChangePassword />
      <Sessions />
    </div>
  );
}

function ChangePassword() {
  const { request, endSession } = useAuth();
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      const res = await request<MessageResponse>('/v1/auth/change-password', {
        method: 'POST',
        body: { currentPassword, newPassword },
      });
      // Every session ended on the server, this one included.
      endSession(res.message);
    } catch (err) {
      setSubmitting(false);
      setError(err instanceof Error ? err.message : String(err));
    }
  }

  return (
    <Section
      title="Change password"
      description="You'll be logged out everywhere, then log in with the new password."
    >
      <form onSubmit={onSubmit} className="space-y-4">
        {error && <Alert tone="error">{error}</Alert>}
        <TextField
          label="Current password"
          type="password"
          autoComplete="current-password"
          required
          value={currentPassword}
          onChange={(e) => setCurrentPassword(e.target.value)}
        />
        <div>
          <TextField
            label="New password"
            type="password"
            autoComplete="new-password"
            required
            minLength={PASSWORD_MIN_LENGTH}
            maxLength={PASSWORD_MAX_LENGTH}
            value={newPassword}
            onChange={(e) => setNewPassword(e.target.value)}
          />
          <PasswordStrength password={newPassword} />
        </div>
        <Button type="submit" loading={submitting} loadingText="Changing…">
          Change password
        </Button>
      </form>
    </Section>
  );
}

function Sessions() {
  const { request, endSession } = useAuth();
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  async function logoutEverywhere() {
    setError(null);
    setSubmitting(true);
    try {
      await request('/v1/auth/logout-all', { method: 'POST' });
      endSession('You were logged out of every session.');
    } catch (err) {
      setSubmitting(false);
      setError(err instanceof Error ? err.message : String(err));
    }
  }

  return (
    <Section
      title="Sessions"
      description="Lost a device, or logged in on a shared computer? End every session of your account, this one included."
    >
      {error && (
        <div className="mb-4">
          <Alert tone="error">{error}</Alert>
        </div>
      )}
      <Button
        variant="secondary"
        onClick={logoutEverywhere}
        loading={submitting}
        loadingText="Logging out…"
      >
        Log out everywhere
      </Button>
    </Section>
  );
}

function Section({
  title,
  description,
  children,
}: {
  title: string;
  description: string;
  children: ReactNode;
}) {
  return (
    <section className="rounded-xl bg-white p-6 shadow-xs ring-1 ring-slate-200">
      <h2 className="text-sm font-semibold text-slate-900">{title}</h2>
      <p className="mt-1 mb-4 text-sm text-slate-600">{description}</p>
      {children}
    </section>
  );
}
