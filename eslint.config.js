import js from '@eslint/js'
import globals from 'globals'
import reactHooks from 'eslint-plugin-react-hooks'
import reactRefresh from 'eslint-plugin-react-refresh'
import { defineConfig, globalIgnores } from 'eslint/config'

export default defineConfig([
  {
    files: ['src/design-system/product/**/*.{js,jsx}', 'src/product/**/*.{js,jsx}'],
    rules: {
      'no-restricted-imports': ['error', { patterns: [{
        group: ['**/site/**', '**/site'],
        message: 'Product code cannot depend on the website or its design system.',
      }] }],
    },
  },
  {
    files: ['src/design-system/site/**/*.{js,jsx}'],
    rules: {
      'no-restricted-imports': ['error', { patterns: [{
        group: ['**/product/**', '**/product', '**/site/pages/**', '**/site/components/**'],
        message: 'Site primitives depend on shared foundations only. Compose product previews in src/site.',
      }] }],
    },
  },
  globalIgnores(['dist']),
  {
    files: ['**/*.{js,jsx}'],
    extends: [
      js.configs.recommended,
      reactHooks.configs.flat.recommended,
      reactRefresh.configs.vite,
    ],
    languageOptions: {
      ecmaVersion: 2020,
      globals: globals.browser,
      parserOptions: {
        ecmaVersion: 'latest',
        ecmaFeatures: { jsx: true },
        sourceType: 'module',
      },
    },
    rules: {
      'no-unused-vars': ['error', { varsIgnorePattern: '^[A-Z_]' }],
    },
  },
])
