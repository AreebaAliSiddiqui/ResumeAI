import { afterEach, describe, expect, it, vi } from 'vitest';

import { GET } from './route';

vi.mock('next/headers', () => ({
  cookies: () => Promise.resolve({ get: () => undefined }),
}));

function download(body: ReadableStream<Uint8Array>): Promise<Response> {
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(body, { status: 200 })));
  return GET(new Request('http://localhost/r/abc/resume.pdf'), {
    params: Promise.resolve({ slug: 'abc' }),
  });
}

describe('shared PDF download', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('has read the whole file from the API before it replies', async () => {
    let finished = false;
    const response = await download(
      new ReadableStream({
        async start(controller) {
          controller.enqueue(new TextEncoder().encode('%PDF-'));
          await new Promise((resolve) => setTimeout(resolve, 20));
          controller.enqueue(new TextEncoder().encode('1.7'));
          finished = true;
          controller.close();
        },
      }),
    );
    expect(finished).toBe(true);
    expect(response.status).toBe(200);
    expect(await response.text()).toBe('%PDF-1.7');
  });

  it('returns to the page when the file breaks off', async () => {
    const response = await download(
      new ReadableStream({
        start(controller) {
          controller.enqueue(new TextEncoder().encode('%PDF-'));
          controller.error(new Error('timed out'));
        },
      }),
    );
    expect(response.status).toBe(303);
    expect(response.headers.get('Location')).toBe('/r/abc?error=pdf');
  });
});
