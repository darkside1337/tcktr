import nextVitals from "eslint-config-next/core-web-vitals";

const config = [
  {
    ignores: [
      ".next/**",
      ".next-prod/**",
      ".next-rtl/**",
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
];

export default config;
