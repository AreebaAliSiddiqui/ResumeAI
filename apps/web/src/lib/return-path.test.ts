import { describe, expect, it } from 'vitest';

import { safeReturnPath, withReturnPath } from './return-path';

describe('safeReturnPath', () => {
  it('keeps paths of this site with their query', () => {
    expect(safeReturnPath('/extension/connect?state=a-b_c&challenge=d')).toBe(
      '/extension/connect?state=a-b_c&challenge=d',
    );
  });

  it.each([
    null,
    undefined,
    '',
    'app',
    'https://evil.example',
    'javascript:alert(1)',
    '//evil.example',
    '/\\evil.example',
    '/\t/evil.example',
    '/.//evil.example',
    '/app/..//evil.example',
    '//[',
    '/api/auth/sign-out',
  ])('falls back to the app for %j', (next) => {
    expect(safeReturnPath(next)).toBe('/app');
  });
});

describe('withReturnPath', () => {
  it('adds the path only when it is not the default', () => {
    expect(withReturnPath('/sign-up', '/app')).toBe('/sign-up');
    expect(withReturnPath('/sign-up', '/a?b=1&c=2')).toBe('/sign-up?next=%2Fa%3Fb%3D1%26c%3D2');
    expect(withReturnPath('/verify-email?email=x', '/a')).toBe('/verify-email?email=x&next=%2Fa');
  });
});
