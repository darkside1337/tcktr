import { defineConfig } from "react-doctor/api";

export default defineConfig({
  ignore: {
    files: [
      ".next/**",
      ".next-prod/**",
      ".next-rtl/**",
      ".test-runs/**",
      "playwright-report/**",
      "test-results/**",
      "test-reports/**",
      "coverage/**",
      "dist/**",
    ],
    overrides: [],
  },
});
