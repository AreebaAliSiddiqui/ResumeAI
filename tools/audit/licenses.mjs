/**
 * Fails when a package that ships with the app has a licence that was not approved.
 * Usage: node tools/audit/licenses.mjs
 */
import { execFileSync, execSync } from 'node:child_process';

const APPROVED = [
  /^(MIT|MIT-0|MIT-CMU|ISC|0BSD|Unlicense|Zlib|CC0-1\.0|BlueOak-1\.0\.0|PSF-2\.0|CNRI-Python|HPND)$/,
  /^Apache-2\.0$/,
  /^BSD(-[234]-Clause)?$/,
  /^(CC-BY-4\.0|OFL-1\.1)$/, // Data and fonts
  /^MPL-2\.0$/, // Used unchanged
  /^LGPL-(2\.1-only|3\.0-or-later)$/, // docxtpl, psycopg and libvips of sharp, used unchanged as separate libraries
];

/** Words that Python packages use instead of SPDX names. */
const ALIASES = [
  [/apache/i, 'Apache-2.0'],
  [/^(the )?mit( license)?$/i, 'MIT'],
  [/mozilla public license 2/i, 'MPL-2.0'],
  [/(lesser general public|lgpl).*(3|v3)/i, 'LGPL-3.0-or-later'],
  [/^(new |modified |3-clause )?bsd( 3-clause)?( license)?$|^bsd license$/i, 'BSD-3-Clause'],
  [/^isc license.*$/i, 'ISC'],
  [/python software foundation|^psf/i, 'PSF-2.0'],
];

const normalise = (name) =>
  ALIASES.find(([pattern]) => pattern.test(name.trim()))?.[1] ?? name.trim();
const isApproved = (name) => APPROVED.some((pattern) => pattern.test(normalise(name)));

/** One approved choice is enough for "OR", and everything is needed for "AND". */
function approved(expression) {
  const text = expression.replace(/[()]/g, ' ');
  return text
    .split(/\s+OR\s+/i)
    .some((choice) => choice.split(/\s+AND\s+|;\s*/i).every((name) => isApproved(name)));
}

/** Packages that only name their licence in a file. Check a new one by hand. */
const KNOWN = { py_rust_stemmers: 'MIT' };
const isOurs = (name) => name.startsWith('resumeai-');

const problems = [];
let count = 0;
const see = (where, name, license) => {
  count += 1;
  if (!approved(license)) problems.push(`${where}: ${name} (${license})`);
};

const web = JSON.parse(
  execSync('pnpm licenses list --prod --json', { encoding: 'utf8', maxBuffer: 1 << 27 }),
);
for (const [license, packages] of Object.entries(web)) {
  for (const item of packages) see('web', item.name, license);
}

const PYTHON = `
import importlib.metadata as m, json
rows = []
for d in m.distributions():
    i = d.metadata
    names = [c.split(" :: ")[-1] for c in i.get_all("Classifier") or [] if c.startswith("License ::")]
    short = i.get("License") or ""
    rows.append([i["Name"], i.get("License-Expression") or "; ".join(n for n in names if n != "OSI Approved") or (short if len(short) < 80 else "see text")])
print(json.dumps(rows))
`;
for (const project of ['apps/api', 'apps/worker']) {
  const output = execFileSync('uv', ['run', '--frozen', '--no-dev', 'python', '-c', PYTHON], {
    cwd: project,
    encoding: 'utf8',
  });
  for (const [name, license] of JSON.parse(output)) {
    if (!isOurs(name)) see(project, name, KNOWN[name] ?? (license || 'none'));
  }
}

console.log(`${String(count)} packages checked`);
if (problems.length > 0) {
  console.error(`Not approved:\n${[...new Set(problems)].sort().join('\n')}`);
  process.exit(1);
}
