import js from '@eslint/js';
import tseslint from 'typescript-eslint';

const ENGINE_AGNOSTIC_DIRS = [
  'src/core/**/*.ts',
  'src/track/**/*.ts',
  'src/modes/**/*.ts',
  'src/meta/**/*.ts',
  'src/monetization/**/*.ts',
  'src/analytics/**/*.ts',
];

export default tseslint.config(
  {
    ignores: [
      'dist/**',
      'coverage/**',
      'qa-artifacts/**',
      'node_modules/**',
      'android/**',
      'ios/**',
      'eslint.config.js',
    ],
  },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  {
    files: ['src/**/*.ts', '*.config.ts'],
    languageOptions: {
      ecmaVersion: 2022,
      sourceType: 'module',
    },
    rules: {
      '@typescript-eslint/no-explicit-any': 'error',
      '@typescript-eslint/consistent-type-imports': [
        'error',
        { prefer: 'type-imports', fixStyle: 'inline-type-imports' },
      ],
      '@typescript-eslint/no-unused-vars': [
        'error',
        { argsIgnorePattern: '^_', varsIgnorePattern: '^_' },
      ],
    },
  },
  {
    files: ['scripts/**/*.mjs'],
    languageOptions: {
      ecmaVersion: 2022,
      sourceType: 'module',
      globals: {
        console: 'readonly',
        process: 'readonly',
      },
    },
  },
  {
    // ADR 0001 escape hatch: core simulation and business logic must remain engine-agnostic.
    files: ENGINE_AGNOSTIC_DIRS,
    rules: {
      'no-restricted-imports': [
        'error',
        {
          paths: [
            {
              name: 'three',
              message:
                'ADR 0001: Engine-agnostic modules must not import three.',
            },
          ],
          patterns: [
            {
              group: ['three/*', '@capacitor/*'],
              message:
                'ADR 0001: Engine-agnostic modules must not import three or @capacitor/* (use interfaces in src/core/contracts.ts).',
            },
          ],
        },
      ],
    },
  },
);
