import { existsSync, readFileSync } from "node:fs";
import { parseEnv } from "node:util";
import { defineConfig, devices } from "@playwright/test";
import { e2eProdOutputDir } from "./tests/support/run-dir";

// .env.test is authoritative: override inherited values so a shell export or
// .env.local can never point this run at the hosted project.
if (existsSync(".env.test")) {
  for (const [key, value] of Object.entries(
    parseEnv(readFileSync(".env.test", "utf8")),
  )) {
    process.env[key] = value;
  }
}

// Manual-only (`pnpm test:e2e:prod`): this config owns a production build and
// a second server, so it cannot share the CI e2e job's dev server and costs
// more than the ~3 minute budget that would justify a separate CI job. CI runs
// the dev-server suite; run this before a release.
//
// A dedicated port and distDir keep the production smoke independent of the dev
// server (3000) and the e2e dev server (3100) and of their .next/ build output.
const baseURL = "http://localhost:3200";

const serverEnv = Object.fromEntries(
  Object.entries(process.env).filter(
    (entry): entry is [string, string] => entry[1] !== undefined,
  ),
);
serverEnv.NEXT_DIST_DIR = ".next-prod";

export default defineConfig({
  testDir: "./tests/e2e/smoke",
  outputDir: e2eProdOutputDir(),
  fullyParallel: false,
  workers: 1,
  forbidOnly: Boolean(process.env.CI),
  retries: 0,
  reporter: [["list"]],
  use: {
    baseURL,
    timezoneId: "UTC",
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
  },
  projects: [
    {
      name: "chromium",
      use: { ...devices["Desktop Chrome"] },
    },
  ],
  webServer: {
    command: "pnpm exec next build && pnpm exec next start --port 3200",
    url: baseURL,
    reuseExistingServer: false,
    timeout: 180_000,
    env: serverEnv,
  },
});
