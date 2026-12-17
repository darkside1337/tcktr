import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

// Two altitudes, one command: `test` runs both projects; `--project integration`
// narrows to the RLS/database seam.
const setupFiles = ["tests/support/vitest-setup.ts"];
const integrationSetupFiles = [
  ...setupFiles,
  "tests/support/vitest-integration-setup.ts",
];

export default defineConfig({
  resolve: {
    // `server-only` throws unless resolved with the react-server condition;
    // Vitest has no such condition, so point it at the package's empty module.
    alias: {
      "server-only": fileURLToPath(
        new URL("./node_modules/server-only/empty.js", import.meta.url),
      ),
    },
  },
  test: {
    allowOnly: false,
    // CI writes a junit report for artifact-based timing analysis; locally the
    // default reporter already prints per-file durations.
    // Own directory: Playwright clears test-results/ at the start of every run.
    reporters: process.env.CI
      ? ["default", ["junit", { outputFile: "test-reports/vitest-junit.xml" }]]
      : ["default"],
    slowTestThreshold: 1000,
    coverage: {
      provider: "v8",
      reporter: ["text", "html", "lcov"],
      include: ["features/**", "lib/**", "app/**"],
      exclude: [
        "**/*.test.ts",
        "**/*.test.tsx",
        "**/tests/**",
        "drizzle/migrations/**",
      ],
    },
    projects: [
      {
        test: {
          name: "unit",
          allowOnly: false,
          setupFiles,
          include: [
            "features/**/*.test.ts",
            "features/**/*.test.tsx",
            "lib/**/*.test.ts",
            "lib/**/*.test.tsx",
            "app/**/*.test.ts",
            "app/**/*.test.tsx",
            "tests/unit/**/*.test.ts",
            "tests/unit/**/*.test.tsx",
            "!features/**/*.integration.test.ts",
            "!features/**/*.integration.test.tsx",
            "!lib/**/*.integration.test.ts",
            "!lib/**/*.integration.test.tsx",
            "!app/**/*.integration.test.ts",
            "!app/**/*.integration.test.tsx",
          ],
        },
      },
      {
        test: {
          name: "integration",
          allowOnly: false,
          // Named setup/teardown exports sweep crashed runs' markers
          // (`.test-runs/integration/`) before and after the project runs.
          globalSetup: ["tests/support/integration-global-setup.ts"],
          setupFiles: integrationSetupFiles,
          include: [
            "features/**/*.integration.test.ts",
            "lib/**/*.integration.test.ts",
          ],
          fileParallelism: false,
          testTimeout: 30000,
          hookTimeout: 30000,
        },
      },
    ],
  },
});
