import type { Request } from 'express';
import { readSessionCookie } from './session-cookie.js';

const req = (cookie?: string) => ({ headers: { cookie } }) as Request;

describe('readSessionCookie', () => {
  it('finds the session cookie among others', () => {
    expect(readSessionCookie(req('a=1; nh_session=tok.en.x; b=2'))).toBe(
      'tok.en.x',
    );
  });

  it('is undefined without it', () => {
    expect(readSessionCookie(req())).toBeUndefined();
    expect(readSessionCookie(req('nh_session_other=x'))).toBeUndefined();
    expect(readSessionCookie(req('nh_session='))).toBeUndefined();
  });

  it('ignores a malformed value instead of throwing', () => {
    expect(readSessionCookie(req('nh_session=%E0%A4%A'))).toBeUndefined();
  });
});
