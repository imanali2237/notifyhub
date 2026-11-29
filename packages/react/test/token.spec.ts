import { jwtExpiry, normalizeToken, TokenManager } from '../src/core/token.js';
import { fakeJwt } from './helpers.js';

describe('normalizeToken', () => {
  it('a JWT string: expiry read from its exp claim', () => {
    const jwt = fakeJwt(3600);
    const t = normalizeToken(` ${jwt} `);
    expect(t.token).toBe(jwt);
    expect(t.expiresAt).toBeCloseTo(Date.now() + 3600_000, -4);
  });

  it('{ token, expiresAt } (what inbox.createToken returns), also as JSON text', () => {
    const obj = { token: 'abc', expiresAt: '2030-01-01T00:00:00.000Z' };
    expect(normalizeToken(obj)).toEqual({
      token: 'abc',
      expiresAt: Date.parse(obj.expiresAt),
    });
    expect(normalizeToken(JSON.stringify(obj))).toEqual(normalizeToken(obj));
  });

  it('an opaque token has no known expiry', () => {
    expect(normalizeToken('opaque')).toEqual({
      token: 'opaque',
      expiresAt: undefined,
    });
  });

  it('rejects anything else', () => {
    for (const bad of ['', '   ', { token: '' }, null, 42]) {
      expect(() => normalizeToken(bad as never)).toThrow(
        /getToken must return/,
      );
    }
  });

  it('jwtExpiry ignores malformed tokens', () => {
    expect(jwtExpiry('a.%%%.c')).toBeUndefined();
    expect(jwtExpiry('nodots')).toBeUndefined();
  });
});

describe('TokenManager', () => {
  afterEach(() => vi.useRealTimers());

  it('caches the token; parallel callers share one getToken call', async () => {
    const getToken = vi.fn(async () => fakeJwt(3600));
    const tm = new TokenManager(getToken);
    const [a, b] = await Promise.all([tm.get(), tm.get()]);
    expect(a).toBe(b);
    await tm.get();
    expect(getToken).toHaveBeenCalledTimes(1);
    tm.stop();
  });

  it('forceRefresh and invalidate fetch a new token', async () => {
    let n = 0;
    const tm = new TokenManager(async () => `t${++n}`);
    expect(await tm.get()).toBe('t1');
    expect(await tm.get(true)).toBe('t2');
    tm.invalidate();
    expect(await tm.get()).toBe('t3');
    tm.stop();
  });

  it('an almost-expired token is replaced', async () => {
    const getToken = vi
      .fn<() => Promise<string>>()
      .mockResolvedValueOnce(fakeJwt(2))
      .mockResolvedValueOnce('fresh');
    const tm = new TokenManager(getToken);
    await tm.get();
    expect(await tm.get()).toBe('fresh');
    tm.stop();
  });

  it('refreshes a minute before expiry on its own', async () => {
    vi.useFakeTimers();
    const onRefreshed = vi.fn();
    const getToken = vi.fn(async () => fakeJwt(10 * 60));
    const tm = new TokenManager(getToken, onRefreshed);
    await tm.get();
    await vi.advanceTimersByTimeAsync(8 * 60_000);
    expect(getToken).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(60_000 + 1000);
    expect(getToken).toHaveBeenCalledTimes(2);
    expect(onRefreshed).toHaveBeenCalledTimes(1);
    tm.stop();
  });
});
