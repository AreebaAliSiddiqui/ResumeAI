import { describe, expect, it, vi } from 'vitest';

import { ApiClient } from '../index';

describe('@resumeai/api-client', () => {
  it('fetches health status using the configured base URL', async () => {
    const fetchMock = vi.fn<typeof fetch>().mockResolvedValue(
      new Response(JSON.stringify({ status: 'ok', environment: 'local' }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      }),
    );

    const client = new ApiClient({
      baseUrl: 'http://localhost:8000/',
      fetchImpl: fetchMock,
    });

    const result = await client.getHealth();
    expect(result).toEqual({ status: 'ok', environment: 'local' });
    expect(fetchMock).toHaveBeenCalledWith('http://localhost:8000/healthz', {
      headers: { Accept: 'application/json' },
    });
  });

  it('throws on non-OK health responses', async () => {
    const fetchMock = vi.fn<typeof fetch>().mockResolvedValue(new Response('', { status: 503 }));
    const client = new ApiClient({ baseUrl: 'http://localhost:8000', fetchImpl: fetchMock });

    await expect(client.getHealth()).rejects.toThrow('status 503');
  });
});
