import { defineConfig, devices } from "@playwright/test";
import {
  protectShowcaseGeneratedFiles,
  SHOWCASE_BASE_URL,
  SHOWCASE_DIST_DIR,
  showcaseHtmlReportDir,
  showcaseJunitPath,
  showcaseOutputDir,
  showcaseRunDir,
} from "./tests/support/showcase-harness";

// Standalone showcase e2e harness. Run with:
//   pnpm run test:e2e:showcase
// It owns its own port (3102), production build (`.test-runs/showcase/dist`),
// run/output directories and global teardown. The main e2e config never
// matches `tests/showcase/*.spec.ts`; this config never touches main
// `.next-prod`/`.next-rtl` or ports 3100/3101.
//
// `--list` works without `.env.test`: the showcase server wrapper loads the
// local test env lazily only when Playwright actually starts the webServer.
showcaseRunDir();
protectShowcaseGeneratedFiles();
process.env.NEXT_DIST_DIR = SHOWCASE_DIST_DIR;

const showcaseWebServer = {
  // The wrapper reads `.env.test`, enforces local-only Supabase/DB targets and
  // builds/starts with DEMO_ENABLED=1, DEMO_UPLOADS_ENABLED=0, E2E_TEST_AUTH=1.
  command: "node tests/support/showcase-server.mts",
  url: SHOWCASE_BASE_URL,
  reuseExistingServer: false,
  timeout: 240_000,
};

export default defineConfig({
  testDir: "./tests/showcase",
  outputDir: showcaseOutputDir(),
  fullyParallel: false,
  // One local server and shared demo caps/ledger: serial workers keep tests
  // deterministic and keep concurrent assignments within the global cap.
  workers: 1,
  forbidOnly: Boolean(process.env.CI),
  retries: 0,
  globalTimeout: 20 * 60_000,
  reporter: [
    ["list"],
    ["html", { open: "never", outputFolder: showcaseHtmlReportDir() }],
    ["junit", { outputFile: showcaseJunitPath() }],
  ],
  globalTeardown: "./tests/showcase/global-teardown.ts",
  use: {
    baseURL: SHOWCASE_BASE_URL,
    timezoneId: "UTC",
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
    video: "off",
  },
  projects: [
    {
      name: "showcase",
      testMatch: /.*\.spec\.ts/,
      use: { ...devices["Desktop Chrome"] },
    },
  ],
  webServer: showcaseWebServer,
});
