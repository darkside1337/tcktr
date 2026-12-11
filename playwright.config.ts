import { existsSync, readFileSync } from "node:fs";
import { parseEnv } from "node:util";
import { defineConfig, devices } from "@playwright/test";

// .env.test is authoritative: override inherited values so a shell export or
// .env.local can never point this run at the hosted project.
if (existsSync(".env.test")) {
  for (const [key, value] of Object.entries(
    parseEnv(readFileSync(".env.test", "utf8")),
  )) {
    process.env[key] = value;
  }
}

// A dedicated port keeps e2e independent of a developer's dev server on 3000.
const baseURL = process.env.NEXT_PUBLIC_APP_URL ?? "http://localhost:3100";
const port = new URL(baseURL).port || "3000";

const serverEnv = Object.fromEntries(
  Object.entries(process.env).filter(
    (entry): entry is [string, string] => entry[1] !== undefined,
  ),
);

export default defineConfig({
  testDir: "./tests",
  outputDir: "test-results",
  fullyParallel: false,
  workers: 1,
  forbidOnly: Boolean(process.env.CI),
  retries: process.env.CI ? 2 : 0,
  reporter: [["list"]],
  globalTeardown: "./tests/global-teardown.ts",
  use: {
    baseURL,
    timezoneId: "UTC",
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
    video: "retain-on-failure",
  },
  projects: [
    {
      name: "setup",
      testMatch: /auth\.setup\.ts/,
    },
    {
      name: "chromium",
      testMatch: /e2e\/.*\.spec\.ts/,
      dependencies: ["setup"],
      use: { ...devices["Desktop Chrome"] },
    },
  ],
  webServer: {
    command: `pnpm exec next dev --port ${port}`,
    url: baseURL,
    // Always start our own server so it inherits .env.test and can never point
    // at a hosted project left running on the port.
    reuseExistingServer: false,
    timeout: 120_000,
    env: serverEnv,
  },
});
