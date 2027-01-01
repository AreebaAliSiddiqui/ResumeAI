import { Linter } from 'eslint';
import { expect, it } from 'vitest';

import rule from '../../../../tools/eslint/no-hardcoded-ui-text.mjs';

function report(code: string): number {
  return new Linter().verify(code, {
    plugins: { local: { rules: { text: rule } } },
    languageOptions: { parserOptions: { ecmaFeatures: { jsx: true } } },
    rules: { 'local/text': ['error', { names: ['Tailor'] }] },
  }).length;
}

it.each([
  '<p>Save changes</p>',
  '<button aria-label="Close" />',
  '<p>{busy ? "Saving" : null}</p>',
  'const tab = { label: "Resumes" };',
  'throw new Error("Could not save the resume.");',
])('reports %s', (code) => {
  expect(report(code)).toBe(1);
});

it.each([
  '<p>{t("saveChanges")}</p>',
  '<p>Tailor</p>',
  '<p className="text-sm font-medium" />',
  'const kind = { id: "cover_letter", message: "ok" };',
  'fetch("/v1/resumes");',
])('accepts %s', (code) => {
  expect(report(code)).toBe(0);
});
