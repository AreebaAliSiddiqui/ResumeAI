import { afterEach, describe, expect, it, vi } from 'vitest';

import { cardText, fetchSharedResume, isBot, isShareSlug } from './shared-resume';

const visitor = { headers: new Headers({ 'x-forwarded-for': '10.0.0.1, 203.0.113.9' }) };

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('shared resume', () => {
  it('accepts only slugs that the API creates', () => {
    expect(isShareSlug('aZ09_-aZ09_-aZ09_-aZ09')).toBe(true);
    for (const slug of ['', '../jobs', 'a/b', 'a%2Fb', 'a?b', 'é', 'x'.repeat(33)]) {
      expect(isShareSlug(slug)).toBe(false);
    }
  });

  it('does not count link previews as views', () => {
    expect(isBot(null)).toBe(true);
    expect(isBot('Mozilla/5.0 (compatible; Googlebot/2.1)')).toBe(true);
    expect(isBot('Slackbot-LinkExpanding 1.0')).toBe(true);
    expect(isBot('Mozilla/5.0 (Windows NT 10.0) Chrome/140.0 Safari/537.36')).toBe(false);
  });

  it('shortens card text and leaves out letters that it cannot draw', () => {
    expect(cardText(' Zoë Fernández ', 40)).toBe('Zoë Fernández');
    expect(cardText('x'.repeat(50), 10)).toBe(`${'x'.repeat(9)}…`);
    expect(cardText('محمد', 40)).toBeNull();
    expect(cardText('Zoë 🚀', 40)).toBeNull();
    expect(cardText('', 40)).toBeNull();
  });

  it('passes on the address of the visitor and tells missing links from failures', async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response('{}', { status: 404 }));
    vi.stubGlobal('fetch', fetchMock);
    expect(await fetchSharedResume('abc', visitor, true)).toBeNull();
    const [url, init] = fetchMock.mock.calls[0] as [string, { headers: Record<string, string> }];
    expect(url).toMatch(/\/v1\/public\/shares\/abc\?count_view=true$/);
    expect(init.headers['X-Client-IP']).toBe('203.0.113.9');

    fetchMock.mockResolvedValue(new Response('{}', { status: 503 }));
    await expect(fetchSharedResume('abc', visitor, false)).rejects.toThrow('503');
    fetchMock.mockClear();
    expect(await fetchSharedResume('../x', visitor, false)).toBeNull();
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
