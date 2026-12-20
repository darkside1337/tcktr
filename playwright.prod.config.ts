import { defineConfig, devices } from "@playwright/test";
import baseConfig, { prodWebServer } from "./playwright.config";
import { e2eProdOutputDir } from "./tests/support/run-dir";

// Manual-only (`pnpm test:e2e:prod`): the public smoke on a production build.
//
// The main e2e suite now also runs a production build, so this is the same
// `.next-prod` build and the same port 3100 server as `pnpm test:e2e`,
// restricted to tests/e2e/smoke. Sharing one build/port is deliberate: two
// configs each owning `.next-prod` could clobber each other's output, and the
// fixed port already makes concurrent invocations fail cleanly per checkout.
export default defineConfig({
  ...baseConfig,
  testDir: "./tests/e2e/smoke",
  outputDir: e2eProdOutputDir(),
  workers: 1,
  reporter: [["list"]],
  // Only the production server: the manual smoke never needs the RTL dev server.
  webServer: prodWebServer,
  projects: [
    {
      name: "smoke",
      use: { ...devices["Desktop Chrome"] },
    },
  ],
});
