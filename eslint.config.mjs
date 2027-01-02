import js from '@eslint/js';
import prettierConfig from 'eslint-config-prettier';
import tseslint from 'typescript-eslint';

import noHardcodedUiText from './tools/eslint/no-hardcoded-ui-text.mjs';

export default tseslint.config(
  {
    ignores: [
      '**/node_modules/**',
      '**/dist/**',
      '**/.next/**',
      '**/coverage/**',
      '**/storybook-static/**',
      '**/playwright-report/**',
      '**/test-results/**',
      'lighthouserc.cjs',
      // Next writes this file on every build.
      'apps/web/next-env.d.ts',
      // Runs inside k6, which has modules of its own.
      'infra/load/**',
      'playwright.config.ts',
      'e2e/**',
      'legacy/**',
      'packages/api-client/src/schema.d.ts',
      '**/.venv/**',
      'apps/api/**',
      'apps/worker/**',
      '**/artifacts/**',
    ],
  },
  js.configs.recommended,
  ...tseslint.configs.strictTypeChecked,
  {
    languageOptions: {
      parserOptions: {
        projectService: {
          allowDefaultProject: [
            'eslint.config.mjs',
            'playwright.config.ts',
            'packages/api-client/scripts/*.mjs',
            'apps/web/server.mjs',
            'apps/web/public/sw.js',
            'apps/web/postcss.config.mjs',
            'apps/extension/scripts/*.mjs',
            'tools/eslint/*.mjs',
            'tools/audit/*.mjs',
          ],
        },
        tsconfigRootDir: import.meta.dirname,
      },
    },
    rules: {
      '@typescript-eslint/no-explicit-any': 'error',
    },
  },
  {
    files: ['apps/web/src/**/*.{ts,tsx}', 'packages/ui/src/components/**/*.tsx'],
    ignores: [
      '**/*.test.{ts,tsx}',
      '**/*.stories.tsx',
      'apps/web/src/test/**',
      // English defaults of the package. The app passes translations.
      'packages/ui/src/components/ui-labels.tsx',
    ],
    plugins: { local: { rules: { 'no-hardcoded-ui-text': noHardcodedUiText } } },
    rules: {
      'local/no-hardcoded-ui-text': [
        'error',
        {
          names: [
            'Tailor',
            'TAILOR',
            'Google',
            'GitHub',
            'Inter',
            'Source Sans',
            'Source Serif',
            'Lora + Source Sans',
            'PDF',
            'DOCX',
            'JSON',
            // Typed to confirm the deletion of an account, and compared by the code.
            'DELETE',
          ],
        },
      ],
    },
  },
  {
    files: ['**/*.mjs', 'apps/web/public/sw.js'],
    ...tseslint.configs.disableTypeChecked,
    languageOptions: {
      globals: {
        Buffer: 'readonly',
        console: 'readonly',
        process: 'readonly',
      },
    },
  },
  {
    files: ['apps/web/public/sw.js'],
    languageOptions: {
      globals: {
        caches: 'readonly',
        fetch: 'readonly',
        location: 'readonly',
        Response: 'readonly',
        self: 'readonly',
        URL: 'readonly',
      },
    },
  },
  prettierConfig,
);
