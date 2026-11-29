import { parseRateLimit } from './rate-limit.parse.js';

describe('parseRateLimit', () => {
  it.each([
    ['10/15m', 10, 900],
    ['600/1m', 600, 60],
    ['5/30s', 5, 30],
    ['1000/1h', 1000, 3600],
    [' 20 / 2m ', 20, 120],
  ])('%s', (value, limit, windowSeconds) => {
    expect(parseRateLimit(value)).toEqual({ limit, windowSeconds });
  });

  it.each(['', '10', '10/', '/1m', '10/1', '10/1d', '0/1m', '10/0s', '-1/1m'])(
    'rejects %j',
    (value) => {
      expect(parseRateLimit(value)).toBeUndefined();
    },
  );
});
