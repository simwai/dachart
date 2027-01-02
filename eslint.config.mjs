import pluginVue from 'eslint-plugin-vue'
import tseslint from 'typescript-eslint'

// Flat config: TypeScript rules for sources, Vue rules for SFCs.
// Prettier owns formatting; ESLint owns correctness only.
//
// Type-aware rules run on the projects that own a tsconfig with full
// module resolution (shared, server, web src, tests). Root-level tooling
// files (scripts/, vite.tunnel.config.ts, this config) stay on the
// non-type-aware rule set: no tsconfig includes them, so the type
// checker program cannot see them either.
const typeCheckedFiles = [
  'packages/shared/src/**/*.ts',
  'apps/server/src/**/*.ts',
  'apps/web/src/**/*.ts',
  'apps/web/vite.config.ts',
  'tests/**/*.ts',
]

export default tseslint.config(
  {
    ignores: ['**/dist/**', '**/dist-server/**', '**/node_modules/**', 'data/**'],
  },
  ...tseslint.configs.recommended,
  ...pluginVue.configs['flat/recommended'],
  {
    files: ['**/*.vue'],
    languageOptions: {
      parserOptions: {
        parser: tseslint.parser,
      },
    },
  },
  {
    rules: {
      // No semicolons in this codebase; Prettier (semi: false) owns that,
      // so the core rule stays off and never fights the formatter.
      semi: 'off',
      '@typescript-eslint/no-explicit-any': 'error',
      '@typescript-eslint/consistent-type-imports': 'error',
      // Destructuring a key away (`const { drop: _drop, ...rest }`) is
      // the codebase's omit idiom, so rest siblings are exempt; every
      // other unused variable stays an error.
      '@typescript-eslint/no-unused-vars': ['error', { ignoreRestSiblings: true }],
      eqeqeq: ['error', 'always', { null: 'ignore' }],
      'prefer-const': 'error',
      'no-var': 'error',
      '@typescript-eslint/no-non-null-assertion': 'error',
      // Object shapes are interfaces (they live in *.interface.ts
      // files); `type` stays for unions, intersections and mapped
      // shapes.
      '@typescript-eslint/consistent-type-definitions': ['error', 'interface'],
      '@typescript-eslint/array-type': ['error', { default: 'array-simple' }],
      '@typescript-eslint/prefer-for-of': 'error',
      '@typescript-eslint/no-dynamic-delete': 'error',
      'vue/multi-word-component-names': 'off',
      // The three v-html call sites carry targeted, justified
      // eslint-disable comments (KaTeX output and escaped markdown
      // only), so the rule itself can stay an error.
      'vue/no-v-html': 'error',
      // Prettier owns all formatting, including attribute line breaks,
      // element content newlines, and self-closing style in templates.
      'vue/max-attributes-per-line': 'off',
      'vue/singleline-html-element-content-newline': 'off',
      'vue/html-self-closing': 'off',
      // Indentation and closing-bracket placement are formatting too; the
      // data window's nested spans (Phase 2) are where Prettier and these
      // two rules first disagreed.
      'vue/html-indent': 'off',
      'vue/html-closing-bracket-newline': 'off',
      // Optional props are typed via defineProps (STACK-frontend); Vue 3.5
      // handles them natively, so the legacy default-prop rule does not apply.
      'vue/require-default-prop': 'off',
    },
  },
  {
    files: typeCheckedFiles,
    languageOptions: {
      parserOptions: {
        projectService: true,
        tsconfigRootDir: import.meta.dirname,
      },
    },
    rules: {
      '@typescript-eslint/await-thenable': 'error',
      '@typescript-eslint/no-confusing-void-expression': 'error',
      '@typescript-eslint/no-floating-promises': 'error',
      '@typescript-eslint/no-misused-promises': 'error',
      '@typescript-eslint/no-for-in-array': 'error',
      '@typescript-eslint/no-unnecessary-type-assertion': 'error',
      '@typescript-eslint/no-unnecessary-type-arguments': 'error',
      '@typescript-eslint/restrict-plus-operands': 'error',
      '@typescript-eslint/restrict-template-expressions': 'error',
      '@typescript-eslint/only-throw-error': 'error',
      '@typescript-eslint/no-base-to-string': 'error',
      '@typescript-eslint/unbound-method': 'error',
      // Every switch in the codebase already ends in a default arm;
      // the option keeps the rule from demanding a duplicate
      // `case undefined` next to it.
      '@typescript-eslint/switch-exhaustiveness-check': [
        'error',
        { allowDefaultCaseForExhaustiveSwitch: true },
      ],
      '@typescript-eslint/prefer-optional-chain': 'error',
      '@typescript-eslint/explicit-function-return-type': [
        'error',
        {
          allowExpressions: true,
          allowTypedFunctionExpressions: true,
          allowHigherOrderFunctions: true,
          allowDirectConstAssertionInArrowFunctions: true,
          allowConciseArrowFunctionExpressionsStartingWithVoid: true,
        },
      ],
      '@typescript-eslint/no-unsafe-argument': 'error',
      '@typescript-eslint/no-unsafe-assignment': 'error',
      '@typescript-eslint/no-unsafe-call': 'error',
      '@typescript-eslint/no-unsafe-member-access': 'error',
      '@typescript-eslint/no-unsafe-return': 'error',
    },
  },
  {
    // The web app's type program cannot resolve types imported from
    // .vue SFCs (vue-tsc can; the plain program behind this lint run
    // cannot), which turns a few unsafe-* findings into artefacts.
    // The family therefore warns in web sources instead of erroring;
    // server and shared sources error on the same rules above.
    files: ['apps/web/src/**/*.ts'],
    rules: {
      '@typescript-eslint/no-unsafe-argument': 'warn',
      '@typescript-eslint/no-unsafe-assignment': 'warn',
      '@typescript-eslint/no-unsafe-call': 'warn',
      '@typescript-eslint/no-unsafe-member-access': 'warn',
      '@typescript-eslint/no-unsafe-return': 'warn',
    },
  },
  {
    // Test code reads parsed JSON and mock objects whose shapes are
    // asserted by the expectations around them; the unsafe-* family
    // stays off there (133 findings at audit time, all of that kind).
    files: ['tests/**/*.ts'],
    rules: {
      '@typescript-eslint/no-unsafe-argument': 'off',
      '@typescript-eslint/no-unsafe-assignment': 'off',
      '@typescript-eslint/no-unsafe-call': 'off',
      '@typescript-eslint/no-unsafe-member-access': 'off',
      '@typescript-eslint/no-unsafe-return': 'off',
    },
  },
)
