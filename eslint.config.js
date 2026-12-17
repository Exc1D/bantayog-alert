import js from '@eslint/js'
import tseslint from 'typescript-eslint'
import react from 'eslint-plugin-react'
import reactHooks from 'eslint-plugin-react-hooks'
import jsxA11y from 'eslint-plugin-jsx-a11y'
import globals from 'globals'

// tseslint.config is deprecated in favor of ESLint's defineConfig, but ESLint 9.39 does
// not expose defineConfig as a named ESM export. Safe to disable until ESLint ships it.
// eslint-disable-next-line @typescript-eslint/no-deprecated
export default tseslint.config(
  {
    ignores: [
      '**/dist/**',
      // Build output only: '**/lib/**' also skipped hand-written src/lib code.
      'lib/**',
      'functions/lib/**',
      'packages/*/lib/**',
      '**/.turbo/**',
      '**/coverage/**',
      '**/node_modules/**',
      'infra/terraform/**',
      '**/.firebase/**',
      'test-staging.mjs',
      'functions/scripts/**',
      'scripts/**',
      // Plain-JS service workers — excluded from TypeScript project service.
      'apps/responder-app/public/firebase-messaging-sw.js',
      'apps/citizen-pwa/public/sw.js',
      // k6 load-test scripts — plain JS, not part of any TS project.
      'e2e-tests/k6/**/*.js',
      // Playwright e2e tests — isolated from main TS project.
      'apps/admin-desktop/e2e/**',
      'apps/admin-desktop/playwright.config.ts',
      // shared-types test files — excluded from build tsconfig.
      'packages/shared-types/**/*.test.ts',
    ],
  },

  // JS + TS baseline
  js.configs.recommended,
  ...tseslint.configs.strictTypeChecked,
  ...tseslint.configs.stylisticTypeChecked,

  // Global settings for TS projects
  {
    languageOptions: {
      parserOptions: {
        projectService: true,
        tsconfigRootDir: import.meta.dirname,
      },
    },
    rules: {
      '@typescript-eslint/no-explicit-any': 'error',
      // `const { now: _now, ...payload } = deps` strips a key; don't flag it.
      '@typescript-eslint/no-unused-vars': ['error', { ignoreRestSiblings: true }],
      // TODO(phase-2): enable @typescript-eslint/no-unsafe-assignment
      '@typescript-eslint/no-unsafe-assignment': 'off',
      '@typescript-eslint/use-unknown-in-catch-callback-variable': 'error',
      'no-console': ['error', { allow: ['error', 'warn'] }],
      'no-restricted-syntax': [
        'error',
        {
          selector: "CallExpression[callee.property.name='doc'] TemplateLiteral",
          message:
            "Don't build Firestore paths with template literals. Use doc() with validated IDs.",
        },
      ],
    },
  },

  // React apps + shared-ui
  {
    files: ['apps/**/*.{ts,tsx}', 'packages/shared-ui/**/*.{ts,tsx}'],
    plugins: { react, 'react-hooks': reactHooks },
    languageOptions: {
      globals: { ...globals.browser },
    },
    settings: { react: { version: '18.3' } },
    rules: {
      ...react.configs.recommended.rules,
      ...reactHooks.configs.recommended.rules,
      'react/react-in-jsx-scope': 'off', // React 17+ JSX transform
      'react/prop-types': 'off', // TypeScript handles it
    },
  },

  // Accessibility — apps only
  {
    files: ['apps/**/*.{ts,tsx}'],
    plugins: { 'jsx-a11y': jsxA11y },
    // eslint-disable-next-line @typescript-eslint/no-unsafe-member-access
    rules: jsxA11y.configs.recommended.rules,
  },

  // Node env — functions + shared-sms-parser + shared-validators
  {
    files: [
      'functions/**/*.ts',
      'packages/shared-sms-parser/**/*.ts',
      'packages/shared-validators/**/*.ts',
    ],
    languageOptions: {
      globals: { ...globals.node },
    },
  },

  // Deployed functions run as real Node ESM, where `import * as x from 'cjs-pkg'`
  // hides module.exports behind x.default. Vitest's interop masks it, so a
  // namespace import of a CommonJS package passes every test and then throws
  // "x.fn is not a function" in production (this broke duplicate clustering).
  {
    files: ['functions/src/**/*.ts'],
    ignores: ['functions/src/**/__tests__/**', 'functions/src/**/*.test.ts'],
    rules: {
      'no-restricted-syntax': [
        'error',
        {
          selector: "CallExpression[callee.property.name='doc'] TemplateLiteral",
          message:
            "Don't build Firestore paths with template literals. Use doc() with validated IDs.",
        },
        {
          selector: 'ImportDeclaration[source.value=/^[^.]/] > ImportNamespaceSpecifier',
          message:
            "Don't namespace-import a package: CommonJS packages lose their exports under Node ESM. Use a default or named import.",
        },
      ],
    },
  },

  // Test files — allow console, relax return types
  {
    files: ['**/*.test.ts', '**/*.test.tsx', '**/test/**/*.ts', 'e2e-tests/**/*.ts'],
    rules: {
      'no-console': 'off',
      '@typescript-eslint/no-non-null-assertion': 'off',
      '@typescript-eslint/no-unsafe-call': 'off',
      '@typescript-eslint/unbound-method': 'off',
      '@typescript-eslint/no-unsafe-member-access': 'off',
      '@typescript-eslint/no-unsafe-return': 'off',
    },
  },

  // Config files themselves (this file + build tool configs)
  // Ignores vite/vitest.config.ts (TypeScript project-service boundary issue)
  {
    ignores: [
      'vitest.config.ts',
      'vitest.workspace.ts',
      '**/vitest.config.ts',
      '**/vitest.workspace.ts',
      'vite.config.ts',
      '**/vite.config.ts',
      'capacitor.config.ts',
      '**/capacitor.config.ts',
    ],
  },
  {
    files: ['**/*.config.{js,ts}', '**/*.config.cjs'],
    languageOptions: {
      globals: { ...globals.node },
      parserOptions: {
        projectService: {
          allowDefaultProject: [
            'apps/citizen-pwa/postcss.config.js',
            'apps/citizen-pwa/tailwind.config.cjs',
            'apps/admin-desktop/postcss.config.js',
            'apps/admin-desktop/tailwind.config.js',
          ],
        },
        tsconfigRootDir: import.meta.dirname,
      },
    },
  },
)
