import { ForbiddenException } from '@nestjs/common';
import type { ConfigService } from '@nestjs/config';
import type { Env } from '../config/env.js';
import type { PrismaService } from '../database/prisma.service.js';
import type { MailService } from '../mail/mail.service.js';
import type { OtpService } from '../otp/otp.service.js';
import { AuthService } from './auth.service.js';
import type { SessionsService } from './sessions.service.js';
import { deriveSetupCode } from './setup-code.js';

const JWT_SECRET = 'j'.repeat(32);
const SIGNUP = {
  email: 'admin@example.com',
  password: 'correct-horse-battery',
  tenantName: 'Acme',
};

function setup(opts: { env?: Partial<Env>; users?: number } = {}) {
  const env: Partial<Env> = {
    NODE_ENV: 'production',
    JWT_SECRET,
    PORT: 3000,
    SIGNUP_ENABLED: false,
    EMAIL_VERIFICATION_REQUIRED: false,
    ...opts.env,
  };
  const create = vi.fn(async ({ data }: { data: { email: string } }) => ({
    id: 'u1',
    email: data.email,
    name: null,
    emailVerifiedAt: null,
    tenant: { id: 't1', name: 'Acme' },
  }));
  const prisma = {
    user: { count: vi.fn(async () => opts.users ?? 0), create },
  } as unknown as PrismaService;
  const config = {
    get: (key: keyof Env) => env[key],
  } as unknown as ConfigService<Env, true>;
  const auth = new AuthService(
    prisma,
    {} as OtpService,
    {} as MailService,
    {} as SessionsService,
    config,
  );
  return { auth, create };
}

describe('AuthService: the first account (setup code)', () => {
  const code = deriveSetupCode(JWT_SECRET);

  it('production: the first signup needs the setup code', async () => {
    const { auth, create } = setup();
    await expect(auth.signup(SIGNUP)).rejects.toThrow(ForbiddenException);
    await expect(
      auth.signup({ ...SIGNUP, setupCode: '0000-0000-0000-0000' }),
    ).rejects.toThrow(/setup code/);
    expect(create).not.toHaveBeenCalled();

    await auth.signup({ ...SIGNUP, setupCode: code });
    expect(create).toHaveBeenCalledOnce();
  });

  it('production: SETUP_CODE replaces the derived code', async () => {
    const { auth } = setup({ env: { SETUP_CODE: 'my-own-setup-code' } });
    await expect(auth.signup({ ...SIGNUP, setupCode: code })).rejects.toThrow(
      ForbiddenException,
    );
    await auth.signup({ ...SIGNUP, setupCode: 'MY-OWN-SETUP-CODE' });
  });

  it('production: later signups need no code', async () => {
    const { auth, create } = setup({ env: { SIGNUP_ENABLED: true }, users: 1 });
    await auth.signup(SIGNUP);
    expect(create).toHaveBeenCalledOnce();
  });

  it('development: no code needed', async () => {
    const { auth, create } = setup({ env: { NODE_ENV: 'development' } });
    await auth.signup(SIGNUP);
    expect(create).toHaveBeenCalledOnce();
  });

  it('refuses a common password before creating anything', async () => {
    const { auth, create } = setup({ env: { NODE_ENV: 'development' } });
    await expect(
      auth.signup({ ...SIGNUP, password: 'password123' }),
    ).rejects.toThrow(/too common/);
    expect(create).not.toHaveBeenCalled();
  });

  it('config() tells the dashboard what to ask for', async () => {
    await expect(setup().auth.config()).resolves.toEqual({
      signupOpen: true,
      setupRequired: true,
      setupCodeRequired: true,
      emailVerificationRequired: false,
    });
    await expect(setup({ users: 2 }).auth.config()).resolves.toEqual({
      signupOpen: false,
      setupRequired: false,
      setupCodeRequired: false,
      emailVerificationRequired: false,
    });
    await expect(
      setup({ env: { NODE_ENV: 'development' } }).auth.config(),
    ).resolves.toMatchObject({ setupRequired: true, setupCodeRequired: false });
  });
});
