import nextVitals from "eslint-config-next/core-web-vitals";

const config = [
  {
    ignores: [
      ".next/**",
      "node_modules/**",
      "drizzle/migrations/**",
      "supabase/**",
      "next-env.d.ts",
    ],
  },
  ...nextVitals,
];

export default config;
