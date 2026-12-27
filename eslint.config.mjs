import nextVitals from "eslint-config-next/core-web-vitals";
import i18next from "eslint-plugin-i18next";

const config = [
  {
    ignores: [
      ".next/**",
      ".next-prod/**",
      ".next-rtl/**",
      ".cloudflare/**",
      ".vinext/**",
      "dist/**",
      "node_modules/**",
      "coverage/**",
      "drizzle/migrations/**",
      "supabase/**",
      "next-env.d.ts",
      "playwright-report/**",
      "test-results/**",
      "test-reports/**",
      ".test-runs/**",
    ],
  },
  ...nextVitals,
  {
    files: ["**/*.{ts,tsx}"],
    languageOptions: {
      parserOptions: {
        projectService: true,
        tsconfigRootDir: import.meta.dirname,
      },
    },
    rules: {
      "@typescript-eslint/no-floating-promises": "error",
    },
  },
  {
    // Replaces the source-scan assertion that used to live in
    // features/organizations/tests/actions.test.ts ("never calls
    // revalidateTag"): the single-argument revalidateTag is deprecated and
    // does nothing without tagged data (PORTING §5).
    rules: {
      "no-restricted-syntax": [
        "error",
        {
          selector: "CallExpression[callee.name='revalidateTag']",
          message:
            "Do not call revalidateTag; use revalidatePath for the affected paths.",
        },
      ],
      // The syntax rule cannot see aliased imports or cache.revalidateTag.
      "no-restricted-imports": [
        "error",
        {
          paths: [
            {
              name: "next/cache",
              importNames: ["revalidateTag"],
              message:
                "Do not import revalidateTag; use revalidatePath for the affected paths.",
            },
          ],
        },
      ],
    },
  },
  {
    // Slice 11 ratchet: every production source file is checked, not a
    // per-slice allowlist. Tests carry English fixtures and are excluded; D6's
    // /design-system English/LTR island is switched off in the next object.
    files: [
      "app/**/*.{ts,tsx}",
      "features/**/*.{ts,tsx}",
      "components/**/*.{ts,tsx}",
      "lib/**/*.{ts,tsx}",
    ],
    ignores: ["**/tests/**", "**/*.test.*", "tests/**"],
    plugins: { i18next },
    rules: {
      "i18next/no-literal-string": [
        "error",
        {
          mode: "jsx-only",
          "jsx-attributes": {
            include: [
              "title",
              "aria-label",
              "aria-description",
              "aria-placeholder",
              "aria-roledescription",
              "aria-valuetext",
              "placeholder",
              "alt",
              "label",
            ],
          },
          // t.rich's first argument is a message key, like t's.
          callees: { exclude: ["t", "t.rich"] },
          message: "User-facing copy must come from messages/en.json",
        },
      ],
    },
  },
  {
    // D6: the design system is the English/LTR island, excluded from the
    // catalog and the literal-string rule only. Every other Next.js rule still
    // applies there.
    files: ["app/design-system/**/*.{ts,tsx}"],
    plugins: { i18next },
    rules: {
      "i18next/no-literal-string": "off",
    },
  },
];

export default config;
