import { describe, expect, it, vi } from 'vitest';

import { ApiClient } from '../index';

describe('@resumeai/api-client', () => {
  it('fetches health status and forwards X-Request-ID', async () => {
    const fetchMock = vi.fn<typeof fetch>().mockResolvedValue(
      new Response(JSON.stringify({ status: 'ok', environment: 'local' }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      }),
    );

    const client = new ApiClient({
      baseUrl: 'http://localhost:8000/',
      fetchImpl: fetchMock,
      requestId: 'req-web-123',
    });

    const result = await client.getHealth();
    expect(result).toEqual({ status: 'ok', environment: 'local' });
    expect(fetchMock).toHaveBeenCalledWith('http://localhost:8000/healthz', {
      headers: { Accept: 'application/json', 'X-Request-ID': 'req-web-123' },
    });
  });

  it('fetches readiness and feature flag status', async () => {
    const fetchMock = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            status: 'ready',
            checks: { database: 'ok', valkey: 'ok', r2: 'skipped' },
          }),
          { status: 200 },
        ),
      )
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ key: 'match_radar', enabled: true }), { status: 200 }),
      );

    const client = new ApiClient({ baseUrl: 'http://localhost:8000', fetchImpl: fetchMock });
    expect(await client.getReady()).toEqual({
      status: 'ready',
      checks: { database: 'ok', valkey: 'ok', r2: 'skipped' },
    });
    expect(await client.getFeatureFlag('match_radar')).toEqual({
      key: 'match_radar',
      enabled: true,
    });
  });

  it('throws on non-OK health responses', async () => {
    const fetchMock = vi.fn<typeof fetch>().mockResolvedValue(new Response('', { status: 503 }));
    const client = new ApiClient({ baseUrl: 'http://localhost:8000', fetchImpl: fetchMock });

    await expect(client.getHealth()).rejects.toThrow('status 503');
  });
});
