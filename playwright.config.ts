import { existsSync, readFileSync } from "node:fs";
import { parseEnv } from "node:util";
import { defineConfig, devices } from "@playwright/test";
import {
  e2eHtmlReportDir,
  e2eJunitPath,
  e2eOutputDir,
  e2eRunDir,
} from "./tests/support/run-dir";

// .env.test is authoritative: override inherited values so a shell export or
// .env.local can never point this run at the hosted project.
if (existsSync(".env.test")) {
  for (const [key, value] of Object.entries(
    parseEnv(readFileSync(".env.test", "utf8")),
  )) {
    process.env[key] = value;
  }
}

// One marker directory for this invocation. It is created here in the runner
// and inherited by workers and global teardown, so a concurrent Playwright run
// on the same checkout has its own markers and is never torn down by ours.
e2eRunDir();

// A dedicated port keeps e2e independent of a developer's dev server on 3000.
// A host without an explicit port still needs the resolved port in the URL, or
// Playwright would poll port 80 while Next binds another one.
const configuredUrl = new URL(
  process.env.NEXT_PUBLIC_APP_URL ?? "http://localhost:3100",
);
const port = configuredUrl.port || "3100";
const baseURL = `${configuredUrl.protocol}//${configuredUrl.hostname}:${port}`;

// The suite runs against a production build: `next dev` compiles on demand,
// double-invokes effects under StrictMode and bursts Server Actions, which
// produced load flakes that only existed in dev. `.next-prod` keeps this
// build out of the default `.next/` a developer's dev server is using.
const distDir = ".next-prod";

const serverEnv = Object.fromEntries(
  Object.entries(process.env).filter(
    (entry): entry is [string, string] => entry[1] !== undefined,
  ),
);
serverEnv.NEXT_DIST_DIR = distDir;
// Workers read the server-reference manifest from the build output, so they
// need the same dist directory as the server.
process.env.NEXT_DIST_DIR = distDir;

export default defineConfig({
  testDir: "./tests",
  outputDir: e2eOutputDir(),
  fullyParallel: false,
  // One Next server and one Chromium per worker share a single 4-vCPU CI
  // runner; 2 workers pushed individual tests past their expect budget.
  workers: process.env.PW_WORKERS
    ? Number(process.env.PW_WORKERS)
    : process.env.CI
      ? 1
      : 4,
  forbidOnly: Boolean(process.env.CI),
  retries: 0,
  // Below the 45-minute CI job timeout, leaving room for install, Supabase and
  // artifact upload. It covers the webServer build/start and the suite; a run
  // that would exceed it is reported instead of being killed silently.
  globalTimeout: 20 * 60_000,
  reporter: [
    ["list"],
    ["html", { open: "never", outputFolder: e2eHtmlReportDir() }],
    ["junit", { outputFile: e2eJunitPath() }],
  ],
  globalTeardown: "./tests/global-teardown.ts",
  use: {
    baseURL,
    timezoneId: "UTC",
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
    // Video is encoded for every attempt and discarded on pass; the trace
    // already carries DOM snapshots and network for failures.
    video: "off",
  },
  projects: [
    {
      name: "setup",
      testMatch: /auth\.setup\.ts/,
    },
    {
      // Only the session-dependent auth spec consumes the saved session
      // (test-results/auth.json) and the setup user, so only it waits for setup.
      // The session-independent auth.spec.ts stays in chromium (no storageState).
      name: "auth",
      testMatch: /e2e\/auth-session\.spec\.ts/,
      dependencies: ["setup"],
      use: { ...devices["Desktop Chrome"] },
    },
    {
      name: "chromium",
      testMatch: /e2e\/.*\.spec\.ts/,
      // Mobile has its own device project; the manual smoke config narrows
      // this same server to tests/e2e/smoke; the session-dependent auth spec
      // runs in the auth project so setup does not gate the whole suite.
      testIgnore: [
        /e2e\/mobile-.*\.spec\.ts/,
        /e2e\/smoke\//,
        /e2e\/auth-session\.spec\.ts/,
      ],
      use: { ...devices["Desktop Chrome"] },
    },
    {
      // A real touch device: hasTouch and a coarse pointer, so the
      // [@media(pointer:coarse)] layouts are exercised instead of emulated by
      // a narrow desktop viewport.
      name: "mobile-smoke",
      testMatch: /e2e\/mobile-.*\.spec\.ts/,
      use: { ...devices["Pixel 7"] },
    },
  ],
  webServer: {
    command: `pnpm exec next build && pnpm exec next start --port ${port}`,
    url: baseURL,
    // Always start our own server so it inherits .env.test and can never point
    // at a hosted project left running on the port.
    reuseExistingServer: false,
    // Covers the production build (the bulk of it) plus server startup.
    timeout: 240_000,
    env: serverEnv,
  },
});
