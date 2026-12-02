import { IN_APP_ACTION_URL_PATTERN } from '../../inbox/inbox.constants.js';
import { isSafeActionUrl } from './action-url.js';

describe('isSafeActionUrl', () => {
  it.each([
    '/orders/A42',
    '/',
    '/search?q=a//b',
    'https://shop.example.com/orders/A42',
    'http://localhost:5173/x',
    'HTTPS://shop.example.com',
  ])('allows %s', (url) => expect(isSafeActionUrl(url)).toBe(true));

  it.each([
    '//evil.com',
    '/\\evil.com',
    '/\t/evil.com',
    '/\n/evil.com',
    'javascript:alert(1)',
    ' javascript:alert(1)',
    'data:text/html,<script>alert(1)</script>',
    'evil.com',
    'https:evil.com',
    'https:/\\evil.com',
    '',
  ])('refuses %j', (url) => expect(isSafeActionUrl(url)).toBe(false));
});

describe('IN_APP_ACTION_URL_PATTERN (the template, before rendering)', () => {
  it.each(['/orders/{{orderId}}', 'https://shop.example.com/{{path}}'])(
    'allows %s',
    (url) => expect(IN_APP_ACTION_URL_PATTERN.test(url)).toBe(true),
  );

  it.each([
    '{{url}}',
    '//evil.com',
    '/\\evil.com',
    '/ /evil.com',
    'https://{{host}}',
    'https:///evil.com',
    'javascript:alert(1)',
  ])('refuses %j', (url) =>
    expect(IN_APP_ACTION_URL_PATTERN.test(url)).toBe(false),
  );
});
