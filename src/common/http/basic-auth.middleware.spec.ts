import type { NextFunction, Request, Response } from 'express';
import { basicAuth } from './basic-auth.middleware.js';

const auth = (user: string, pass: string) =>
  `Basic ${Buffer.from(`${user}:${pass}`).toString('base64')}`;

function call(
  middleware: ReturnType<typeof basicAuth>,
  opts: { authorization?: string; ip?: string } = {},
) {
  const req = {
    ip: opts.ip ?? '203.0.113.7',
    socket: {},
    headers: { authorization: opts.authorization },
  } as unknown as Request;
  const result: { status?: number; headers: Record<string, string> } = {
    headers: {},
  };
  const res = {
    status(code: number) {
      result.status = code;
      return this;
    },
    set(key: string, value: string) {
      result.headers[key] = value;
      return this;
    },
    send() {
      return this;
    },
  } as unknown as Response;
  const next = vi.fn() as unknown as NextFunction;
  middleware(req, res, next);
  return {
    ...result,
    passed: (next as ReturnType<typeof vi.fn>).mock.calls.length === 1,
  };
}

describe('basicAuth', () => {
  it('lets the right username and password through', () => {
    const mw = basicAuth('admin', 'secret', 'Q');
    expect(call(mw, { authorization: auth('admin', 'secret') }).passed).toBe(
      true,
    );
  });

  it('asks for a login when credentials are missing or wrong', () => {
    const mw = basicAuth('admin', 'secret', 'Q');
    for (const authorization of [
      undefined,
      auth('admin', 'nope'),
      auth('x', 'secret'),
      'Basic bm9jb2xvbg==',
    ]) {
      const r = call(mw, { authorization });
      expect(r.passed).toBe(false);
      expect(r.status).toBe(401);
      expect(r.headers['WWW-Authenticate']).toContain('Basic realm="Q"');
    }
  });

  it('locks an IP out after too many wrong passwords, until the window ends', () => {
    let now = 0;
    const mw = basicAuth('admin', 'secret', 'Q', {
      maxFailures: 3,
      windowMs: 60_000,
      now: () => now,
    });
    for (let i = 0; i < 3; i++) {
      expect(call(mw, { authorization: auth('admin', 'guess') }).status).toBe(
        401,
      );
    }

    // Even the right password is refused while locked out...
    now = 30_000;
    const locked = call(mw, { authorization: auth('admin', 'secret') });
    expect(locked.passed).toBe(false);
    expect(locked.status).toBe(429);
    expect(locked.headers['Retry-After']).toBe('30');
    // ...but other IPs are not affected.
    expect(
      call(mw, { authorization: auth('admin', 'secret'), ip: '198.51.100.1' })
        .passed,
    ).toBe(true);

    now = 60_000;
    expect(call(mw, { authorization: auth('admin', 'secret') }).passed).toBe(
      true,
    );
  });

  it('a visit without credentials is not counted as a failure', () => {
    const mw = basicAuth('admin', 'secret', 'Q', { maxFailures: 1 });
    call(mw);
    call(mw);
    expect(call(mw, { authorization: auth('admin', 'secret') }).passed).toBe(
      true,
    );
  });

  it('tracks a bounded number of IPs', () => {
    const mw = basicAuth('admin', 'secret', 'Q', {
      maxFailures: 1,
      maxTracked: 2,
    });
    call(mw, { authorization: auth('a', 'b'), ip: '10.0.0.1' });
    call(mw, { authorization: auth('a', 'b'), ip: '10.0.0.2' });
    call(mw, { authorization: auth('a', 'b'), ip: '10.0.0.3' });
    // The oldest entry was dropped to make room.
    expect(
      call(mw, { authorization: auth('admin', 'secret'), ip: '10.0.0.1' })
        .passed,
    ).toBe(true);
    expect(
      call(mw, { authorization: auth('admin', 'secret'), ip: '10.0.0.3' })
        .status,
    ).toBe(429);
  });
});
