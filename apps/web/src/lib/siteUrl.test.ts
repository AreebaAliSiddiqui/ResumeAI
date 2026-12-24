import { afterEach, describe, expect, it } from 'vitest';
import { getSiteUrl } from './siteUrl';

describe('getSiteUrl', () => {
  const originalAppUrl = process.env.NEXT_PUBLIC_APP_URL;
  const originalSiteUrl = process.env.NEXT_PUBLIC_SITE_URL;

  afterEach(() => {
    if (originalAppUrl === undefined) {
      delete process.env.NEXT_PUBLIC_APP_URL;
    } else {
      process.env.NEXT_PUBLIC_APP_URL = originalAppUrl;
    }
    if (originalSiteUrl === undefined) {
      delete process.env.NEXT_PUBLIC_SITE_URL;
    } else {
      process.env.NEXT_PUBLIC_SITE_URL = originalSiteUrl;
    }
  });

  it('prefers NEXT_PUBLIC_APP_URL and strips trailing slashes', () => {
    process.env.NEXT_PUBLIC_APP_URL = 'https://app.resumeai.dev///';
    process.env.NEXT_PUBLIC_SITE_URL = 'https://legacy.example.com';
    expect(getSiteUrl()).toBe('https://app.resumeai.dev');
  });

  it('falls back to NEXT_PUBLIC_SITE_URL when NEXT_PUBLIC_APP_URL is unset', () => {
    delete process.env.NEXT_PUBLIC_APP_URL;
    process.env.NEXT_PUBLIC_SITE_URL = 'https://site.resumeai.dev/';
    expect(getSiteUrl()).toBe('https://site.resumeai.dev');
  });

  it('uses default URL when neither env var is set', () => {
    delete process.env.NEXT_PUBLIC_APP_URL;
    delete process.env.NEXT_PUBLIC_SITE_URL;
    expect(getSiteUrl()).toBe('https://tailor.example.com');
  });
});
