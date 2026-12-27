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
const testIsolation = {
  restoreMocks: true,
  unstubEnvs: true,
  unstubGlobals: true,
} as const;

export default defineConfig({
  resolve: {
    // `server-only` throws unless resolved with the react-server condition;
    // Vitest has no such condition, so point it at the package's empty module.
    // Exact regex entries keep subpaths such as next-intl/plugin resolving to
    // the real package instead of the test doubles.
    alias: [
      {
        find: /^next-intl\/server$/,
        replacement: fileURLToPath(
          new URL("./tests/support/next-intl-server.ts", import.meta.url),
        ),
      },
      {
        // The unit project renders views outside a Next request and provider;
        // this supplies next-intl's hook from the real English catalog.
        find: /^next-intl$/,
        replacement: fileURLToPath(
          new URL("./tests/support/next-intl.ts", import.meta.url),
        ),
      },
      {
        find: /^@\/lib\/i18n\/server$/,
        replacement: fileURLToPath(
          new URL("./tests/support/server.ts", import.meta.url),
        ),
      },
      {
        find: /^@\//,
        replacement: fileURLToPath(new URL("./", import.meta.url)),
      },
      {
        find: /^server-only$/,
        replacement: fileURLToPath(
          new URL("./node_modules/server-only/empty.js", import.meta.url),
        ),
      },
    ],
  },
  test: {
    ...testIsolation,
    allowOnly: false,
    // CI writes a junit report for artifact-based timing analysis; locally the
    // default reporter already prints per-file durations.
    // Own directory: Playwright clears test-results/ at the start of every run.
    reporters: process.env.CI
      ? [
          "default",
          ["junit", { outputFile: "test-reports/vitest-junit.xml" }],
          ["json", { outputFile: "test-reports/vitest-report.json" }],
        ]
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
          ...testIsolation,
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
          ...testIsolation,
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
