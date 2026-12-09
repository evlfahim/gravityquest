// ESLint flat config for GravityQuest.
// Lint = TypeScript type-aware correctness checks plus a guard that keeps
// src/core free of DOM globals (the plugin boundary from step 18).
import tseslint from '@typescript-eslint/eslint-plugin';
import tsparser from '@typescript-eslint/parser';

export default [
  {
    ignores: ['dist/**', 'node_modules/**', 'balance-report.json'],
  },
  {
    files: ['src/**/*.ts', 'tests/**/*.ts', '*.ts'],
    languageOptions: {
      parser: tsparser,
      parserOptions: {
        ecmaVersion: 2022,
        sourceType: 'module',
      },
    },
    plugins: {
      '@typescript-eslint': tseslint,
    },
    rules: {
      'no-unused-vars': 'off',
      '@typescript-eslint/no-unused-vars': ['error', { argsIgnorePattern: '^_' }],
      'no-undef': 'off', // TypeScript handles this
      'no-empty': ['error', { allowEmptyCatch: false }],
      'no-debugger': 'error',
      eqeqeq: ['error', 'smart'],
      'no-var': 'error',
      'prefer-const': 'error',
      'no-duplicate-imports': 'error',
      'no-fallthrough': 'error',
      'no-trailing-spaces': 'warn',
    },
  },
  {
    // Plugin boundary guard: src/core must never touch DOM globals.
    files: ['src/core/**/*.ts'],
    rules: {
      'no-restricted-globals': [
        'error',
        { name: 'window', message: 'src/core must stay DOM-free (plugin boundary).' },
        { name: 'document', message: 'src/core must stay DOM-free (plugin boundary).' },
        { name: 'localStorage', message: 'src/core must stay DOM-free (plugin boundary).' },
        { name: 'requestAnimationFrame', message: 'src/core must stay DOM-free (plugin boundary).' },
        { name: 'fetch', message: 'src/core must stay DOM-free (plugin boundary).' },
      ],
    },
  },
];