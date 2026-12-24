import { describe, expect, it } from 'vitest';

import { describeAuthError } from './auth-errors';
import { describeDevice, describeIpAddress } from './device';
import { isSameOrigin } from './same-origin';

describe('describeDevice', () => {
  it.each([
    [
      'Mozilla/5.0 (Windows NT 10.0) AppleWebKit/537.36 Chrome/130.0 Safari/537.36 Edg/130.0',
      'Edge on Windows',
    ],
    [
      'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) Version/18.0 Safari/604.1',
      'Safari on iOS',
    ],
    ['Mozilla/5.0 (Linux; Android 15) Chrome/130.0 Mobile Safari/537.36', 'Chrome on Android'],
    [null, 'Unknown device'],
  ])('describes %s', (userAgent, expected) => {
    expect(describeDevice(userAgent)).toBe(expected);
  });
});

describe('describeIpAddress', () => {
  it('names loopback and keeps real addresses', () => {
    expect(describeIpAddress('0000:0000:0000:0000:0000:0000:0000:0000')).toBe('This computer');
    expect(describeIpAddress('203.0.113.9')).toBe('203.0.113.9');
    expect(describeIpAddress(null)).toBe('Unknown');
  });
});

describe('describeAuthError', () => {
  it('explains known codes in any case and hides unknown ones', () => {
    expect(describeAuthError(null)).toBeNull();
    expect(describeAuthError('INVALID_TOKEN')).toContain('expired');
    expect(describeAuthError('account_not_linked')).toContain('already exists');
    expect(describeAuthError('<script>')).toBe('Something went wrong. Please try again.');
  });
});

describe('isSameOrigin', () => {
  it('rejects cross-site browser requests', () => {
    const request = (site: string) =>
      new Request('http://localhost/api/account', { headers: { 'sec-fetch-site': site } });
    expect(isSameOrigin(request('same-origin'))).toBe(true);
    expect(isSameOrigin(request('cross-site'))).toBe(false);
    expect(isSameOrigin(request('same-site'))).toBe(false);
  });
});
