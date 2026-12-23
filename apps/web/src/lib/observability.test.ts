import { describe, expect, it } from 'vitest';

import { isEnabled } from './featureFlags';
import { createStructuredLog, getUmamiConfig, scrubPii } from './observability';

describe('web observability and feature flags', () => {
  it('scrubs emails and resume text from error payloads', () => {
    const cleaned = scrubPii({
      message: 'Failed for alex@example.com',
      resume_text: 'Private CV',
      safe: 'ok',
    });
    expect(cleaned).toEqual({
      message: 'Failed for [REDACTED]',
      resume_text: '[REDACTED]',
      safe: 'ok',
    });
  });

  it('creates structured JSON logs with request_id', () => {
    const entry = createStructuredLog('INFO', 'rendered page', 'req-123');
    expect(entry.service).toBe('resumeai-web');
    expect(entry.request_id).toBe('req-123');
  });

  it('parses Umami analytics configuration', () => {
    expect(getUmamiConfig({})).toEqual({ enabled: false });
    expect(
      getUmamiConfig({
        NEXT_PUBLIC_UMAMI_WEBSITE_ID: 'site-1',
        NEXT_PUBLIC_UMAMI_SCRIPT_URL: 'https://analytics.example.com/script.js',
      }),
    ).toEqual({
      enabled: true,
      websiteId: 'site-1',
      scriptUrl: 'https://analytics.example.com/script.js',
    });
  });

  it('evaluates feature flags safely via ApiClient', async () => {
    expect(
      await isEnabled(
        { getFeatureFlag: () => Promise.resolve({ key: 'flag_a', enabled: true }) },
        'flag_a',
      ),
    ).toBe(true);
    expect(
      await isEnabled(
        {
          getFeatureFlag: () => Promise.reject(new Error('network')),
        },
        'flag_a',
      ),
    ).toBe(false);
  });
});
