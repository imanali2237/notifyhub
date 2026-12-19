import { UnauthorizedException, type ExecutionContext } from '@nestjs/common';
import type { SessionsService } from '../sessions.service.js';
import { JwtAuthGuard } from './jwt-auth.guard.js';

function run(headers: Record<string, string>) {
  const verify = vi.fn(async (token: string) => ({ userId: 'u1', token }));
  const guard = new JwtAuthGuard({ verify } as unknown as SessionsService);
  const req = { headers } as {
    headers: Record<string, string>;
    user?: unknown;
  };
  const context = {
    switchToHttp: () => ({ getRequest: () => req }),
  } as ExecutionContext;
  return { result: guard.canActivate(context), verify, req };
}

describe('JwtAuthGuard', () => {
  it('takes the token from the Bearer header', async () => {
    const { result, verify, req } = run({ authorization: 'Bearer abc' });
    await expect(result).resolves.toBe(true);
    expect(verify).toHaveBeenCalledWith('abc');
    expect(req.user).toEqual({ userId: 'u1', token: 'abc' });
  });

  it('takes the token from the session cookie with the CSRF header', async () => {
    const { result, verify } = run({
      cookie: 'nh_session=fromcookie',
      'x-notifyhub-csrf': '1',
    });
    await expect(result).resolves.toBe(true);
    expect(verify).toHaveBeenCalledWith('fromcookie');
  });

  it('refuses the cookie without the CSRF header', async () => {
    const { result, verify } = run({ cookie: 'nh_session=fromcookie' });
    await expect(result).rejects.toThrow(/x-notifyhub-csrf/);
    expect(verify).not.toHaveBeenCalled();
  });

  it('prefers the header when both are sent', async () => {
    const { result, verify } = run({
      authorization: 'Bearer fromheader',
      cookie: 'nh_session=fromcookie',
    });
    await result;
    expect(verify).toHaveBeenCalledWith('fromheader');
  });

  it.each<Record<string, string>>([
    {},
    { authorization: 'Basic abc' },
    { authorization: 'Bearer' },
  ])('refuses %o', async (headers) => {
    await expect(run(headers).result).rejects.toThrow(UnauthorizedException);
  });
});
