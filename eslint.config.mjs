import js from '@eslint/js';
import globals from 'globals';
import reactHooks from 'eslint-plugin-react-hooks';
import tseslint from 'typescript-eslint';

export default tseslint.config(
  {
    ignores: [
      'dist/**',
      'node_modules/**',
      'test-results/**',
      'playwright-report/**',
      'src/generated/**', // generated standalone validator
      'assets/**', // legacy static assets (favicons/PWA), not part of the TS app
    ],
  },
  js.configs.recommended,
  tseslint.configs.recommended,
  {
    // React hooks rules only (the plugin's full presets enable
    // React-Compiler-era rules that are too strict for this codebase).
    files: ['src/**/*.tsx'],
    plugins: { 'react-hooks': reactHooks },
    rules: {
      'react-hooks/rules-of-hooks': 'error',
      'react-hooks/exhaustive-deps': 'warn',
    },
  },
  {
    files: ['**/*.{ts,tsx,mjs}'],
    languageOptions: {
      ecmaVersion: 2022,
      globals: {
        ...globals.browser,
        ...globals.es2022,
      },
    },
    rules: {
      '@typescript-eslint/no-unused-vars': [
        'error',
        { argsIgnorePattern: '^_', varsIgnorePattern: '^_' },
      ],
      '@typescript-eslint/consistent-type-imports': [
        'error',
        { prefer: 'type-imports', fixStyle: 'inline-type-imports' },
      ],
    },
  },
  {
    // Node-side code: tests, e2e, mock server tooling, build scripts.
    files: ['test/**/*.{ts,tsx}', 'e2e/**/*.ts', 'mock/**/*.ts', 'scripts/**/*.mjs', '*.config.{ts,mjs}', 'vitest.config.ts', 'playwright.config.ts'],
    languageOptions: {
      globals: {
        ...globals.node,
      },
    },
  },
);