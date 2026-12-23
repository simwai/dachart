import pluginVue from "eslint-plugin-vue"
import tseslint from "typescript-eslint"

// Flat config: TypeScript rules for sources, Vue rules for SFCs.
// Prettier owns formatting; ESLint owns correctness only.
export default tseslint.config(
  {
    ignores: ["dist/**", "dist-server/**", "node_modules/**", "drizzle/**", "data/**"],
  },
  ...tseslint.configs.recommended,
  ...pluginVue.configs["flat/recommended"],
  {
    files: ["**/*.vue"],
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
      semi: "off",
      "@typescript-eslint/no-explicit-any": "error",
      "@typescript-eslint/consistent-type-imports": "error",
      "vue/multi-word-component-names": "off",
      // Prettier owns all formatting, including attribute line breaks,
      // element content newlines, and self-closing style in templates.
      "vue/max-attributes-per-line": "off",
      "vue/singleline-html-element-content-newline": "off",
      "vue/html-self-closing": "off",
      // Indentation and closing-bracket placement are formatting too; the
      // data window's nested spans (Phase 2) are where Prettier and these
      // two rules first disagreed.
      "vue/html-indent": "off",
      "vue/html-closing-bracket-newline": "off",
      // Optional props are typed via defineProps (STACK-frontend); Vue 3.5
      // handles them natively, so the legacy default-prop rule does not apply.
      "vue/require-default-prop": "off",
    },
  },
)
