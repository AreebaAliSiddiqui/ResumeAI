import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect, it } from 'vitest';

import { clientMessages } from './client-messages';

const SRC = fileURLToPath(new URL('..', import.meta.url));

interface SourceFile {
  client: boolean;
  imports: string[];
  namespaces: string[];
}

const files = new Map<string, SourceFile>();

function locate(from: string, specifier: string): string | null {
  const base = specifier.startsWith('@/')
    ? join(SRC, specifier.slice(2))
    : specifier.startsWith('.')
      ? resolve(dirname(from), specifier)
      : null;
  if (!base) return null;
  return [`${base}.ts`, `${base}.tsx`].find((path) => existsSync(path)) ?? null;
}

function read(path: string): SourceFile {
  const known = files.get(path);
  if (known) return known;
  const code = readFileSync(path, 'utf8');
  const file = {
    client: /^\s*['"]use client/.test(code),
    imports: [
      ...code.matchAll(
        /(?:^|\n)(?:import|export)(?! type)[^;]*?from '([^']+)'|import\('([^']+)'\)/g,
      ),
    ]
      .map((match) => locate(path, match[1] ?? match[2] ?? ''))
      .filter((found) => found !== null),
    namespaces: [...code.matchAll(/useTranslations\('(\w+)'\)|translate\(\s*[`'](\w+)\./g)].map(
      (match) => match[1] ?? match[2] ?? '',
    ),
  };
  files.set(path, file);
  return file;
}

/** The namespaces that run in the browser when a file is part of a page. */
function collect(path: string, inClient: boolean, seen: Set<string>, found: Set<string>): void {
  const file = read(path);
  const client = inClient || file.client;
  const visit = `${path}:${String(client)}`;
  if (seen.has(visit)) return;
  seen.add(visit);
  if (client) for (const name of file.namespaces) found.add(name);
  for (const next of file.imports) collect(next, client, seen, found);
}

it('sends every page the messages its client components use', () => {
  const missing: string[] = [];
  const pages = readdirSync(join(SRC, 'app'), { recursive: true, encoding: 'utf8' }).filter(
    (path) => /(^|[\\/])(page|layout|template|loading|error|not-found|forbidden)\.tsx$/.test(path),
  );
  expect(pages.length).toBeGreaterThan(40);
  for (const page of pages) {
    const path = page.replaceAll('\\', '/');
    const sent = path.startsWith('(admin)/')
      ? path.endsWith('/page.tsx')
        ? clientMessages.admin
        : clientMessages.workspace
      : path.startsWith('app/')
        ? clientMessages.workspace
        : path.startsWith('help/')
          ? clientMessages.help
          : clientMessages.public;
    const used = new Set<string>();
    collect(join(SRC, 'app', page), false, new Set(), used);
    for (const name of used) {
      if (!(name in sent)) missing.push(`${relative('.', path)} needs ${name}`);
    }
  }
  expect(missing).toEqual([]);
});
