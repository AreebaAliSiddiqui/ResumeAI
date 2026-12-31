import { spawnSync } from 'node:child_process';

import { describe, expect, it } from 'vitest';

/** Only refused builds are tested here, because they stop before they touch dist/. */
function release(origins: Record<string, string>) {
  const env = { ...process.env, EXTENSION_APP_ORIGIN: '', EXTENSION_API_ORIGIN: '', ...origins };
  return spawnSync(process.execPath, ['scripts/build.mjs', '--release'], { env, encoding: 'utf8' });
}

describe('release build', () => {
  it.each([
    ['no address', {}, 'must be set'],
    ['localhost', { EXTENSION_APP_ORIGIN: 'https://localhost' }, 'public https://'],
    ['plain http', { EXTENSION_APP_ORIGIN: 'http://app.example' }, 'public https://'],
    ['a path', { EXTENSION_APP_ORIGIN: 'https://app.example/app' }, 'must be an origin'],
    ['a placeholder', { EXTENSION_APP_ORIGIN: 'https://<APP_DOMAIN>' }, 'must be an origin'],
    [
      'a local API',
      {
        EXTENSION_APP_ORIGIN: 'https://app.example',
        EXTENSION_API_ORIGIN: 'http://localhost:8000',
      },
      'EXTENSION_API_ORIGIN',
    ],
  ])('fails with %s', (_, origins, message) => {
    const { status, stderr } = release(origins);
    expect(status).toBe(1);
    expect(stderr).toContain(message);
  });
});
