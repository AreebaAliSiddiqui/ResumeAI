// Builds the extension into dist/. The code is only compiled, never bundled or minified.
//
//   EXTENSION_APP_ORIGIN  the web app, e.g. https://app.example. Needed with --release.
//   EXTENSION_API_ORIGIN  the API, if it has another origin than the web app.
import { execFileSync } from 'node:child_process';
import { cpSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
const release = process.argv.includes('--release');

/** @param {string} name @param {string | undefined} fallback */
function readOrigin(name, fallback) {
  const value = process.env[name]?.trim() || fallback;
  if (!value) throw new Error(`${name} must be set for a release build.`);
  const url = URL.canParse(value) ? new URL(value) : null;
  if (!url || url.origin !== value) {
    throw new Error(`${name} must be an origin such as https://app.example, without a path.`);
  }
  const isLocal = ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname);
  if (release && (url.protocol !== 'https:' || isLocal)) {
    throw new Error(`${name} must be a public https:// address in a release build.`);
  }
  return url;
}

function build() {
  const app = readOrigin('EXTENSION_APP_ORIGIN', release ? undefined : 'http://localhost:3000');
  const api = readOrigin('EXTENSION_API_ORIGIN', release ? app.origin : 'http://localhost:8000');

  rmSync(`${root}dist`, { recursive: true, force: true });
  const tsc = createRequire(import.meta.url).resolve('typescript/bin/tsc');
  execFileSync(process.execPath, [tsc, '-p', `${root}tsconfig.build.json`], { stdio: 'inherit' });
  cpSync(`${root}static`, `${root}dist`, { recursive: true });
  // In the source package the tokens are next to the extension, as they are in the repository.
  cpSync(`${root}../../packages/ui/src/tokens.css`, `${root}dist/tokens.css`);

  const config = readFileSync(`${root}dist/config.js`, 'utf8');
  writeFileSync(
    `${root}dist/config.js`,
    config.replace('__APP_ORIGIN__', app.origin).replace('__API_ORIGIN__', api.origin),
  );

  const manifest = JSON.parse(readFileSync(`${root}static/manifest.json`, 'utf8'));
  // Match patterns cannot hold a port.
  const hosts = [app, api].map(({ protocol, hostname }) => `${protocol}//${hostname}/*`);
  manifest.permissions.push(...new Set(hosts));
  writeFileSync(`${root}dist/manifest.json`, `${JSON.stringify(manifest, null, 2)}\n`);
  console.log(`Built the extension for ${app.origin}`);
}

try {
  build();
} catch (error) {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
}
