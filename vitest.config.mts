import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";
import { integrationRunDir } from "./tests/support/integration-run-dir.ts";
import {
  INTEGRATION_TEST_INCLUDE,
  UNIT_TEST_EXCLUDE,
  UNIT_TEST_INCLUDE,
} from "./vitest.projects.mts";

integrationRunDir();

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
      "@": fileURLToPath(new URL("./", import.meta.url)),
      "server-only": fileURLToPath(
        new URL("./node_modules/server-only/empty.js", import.meta.url),
      ),
      "use-intl": fileURLToPath(
        new URL(
          "./node_modules/.pnpm/use-intl@4.16.2_@types+react@19.3.3_react@19.3.1/node_modules/use-intl/dist/esm/production/index.js",
          import.meta.url,
        ),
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
      include: [
        "features/**",
        "lib/**",
        "app/**",
        "i18n/**",
        "proxy.ts",
        "components/**",
      ],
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
            ...UNIT_TEST_INCLUDE,
            ...UNIT_TEST_EXCLUDE.map((pattern) => `!${pattern}`),
          ],
        },
      },
      {
        test: {
          name: "integration",
          allowOnly: false,
          // Named setup/teardown exports sweep stale crashed-run markers
          // under `.test-runs/integration/` before the run and clean only
          // this invocation's directory at teardown.
          globalSetup: ["tests/support/integration-global-setup.ts"],
          setupFiles: integrationSetupFiles,
          include: INTEGRATION_TEST_INCLUDE,
          fileParallelism: false,
          testTimeout: 30000,
          hookTimeout: 30000,
        },
      },
    ],
  },
});
