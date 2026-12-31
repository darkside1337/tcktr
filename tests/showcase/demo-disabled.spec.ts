import { spawn, type ChildProcess } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { createServer } from "node:net";
import { join } from "node:path";
import { parseEnv } from "node:util";
import type { Page } from "@playwright/test";
import { expect, test } from "@playwright/test";
import {
  SHOWCASE_BASE_URL,
  SHOWCASE_DIST_DIR,
} from "@/tests/support/showcase-harness";
import { ShowcaseRealFixture } from "@/tests/support/showcase-auth";

const CRON_SECRET = "showcase-disabled-cron-secret";

function getFreePort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const server = createServer();
    server.on("error", reject);
    server.listen(0, "127.0.0.1", () => {
      const address = server.address();
      if (typeof address !== "object" || address === null) {
        server.close(() =>
          reject(new Error("Could not allocate a local port")),
        );
        return;
      }
      const { port } = address;
      server.close((error) => (error ? reject(error) : resolve(port)));
    });
  });
}

type DisabledServer = { url: string; stop: () => Promise<void> };

async function startDisabledServer(): Promise<DisabledServer> {
  expect(existsSync(".env.test"), "disabled demo spec needs .env.test").toBe(
    true,
  );
  expect(
    existsSync(join(SHOWCASE_DIST_DIR, "BUILD_ID")),
    "disabled demo spec needs the showcase build",
  ).toBe(true);
  const fileEnv = parseEnv(readFileSync(".env.test", "utf8"));
  const port = await getFreePort();
  const url = `http://127.0.0.1:${port}`;
  const env: NodeJS.ProcessEnv = {
    ...process.env,
    ...fileEnv,
    DEMO_ENABLED: "0",
    CRON_SECRET,
    DEMO_SIGN_IN_URL: "/login",
    E2E_TEST_AUTH: "1",
    I18N_ARABIC_ENABLED: "1",
    NEXT_PUBLIC_APP_URL: SHOWCASE_BASE_URL,
    NEXT_DIST_DIR: SHOWCASE_DIST_DIR,
    NODE_ENV: "production",
  };
  const pnpm = process.platform === "win32" ? "pnpm.cmd" : "pnpm";
  const child: ChildProcess = spawn(
    pnpm,
    [
      "exec",
      "next",
      "start",
      "--hostname",
      "127.0.0.1",
      "--port",
      String(port),
    ],
    {
      cwd: process.cwd(),
      env,
      stdio: ["ignore", "pipe", "pipe"],
      detached: process.platform !== "win32",
    },
  );
  let output = "";
  child.stdout?.on("data", (chunk: Buffer) => {
    output += chunk.toString();
  });
  child.stderr?.on("data", (chunk: Buffer) => {
    output += chunk.toString();
  });
  let exited = false;
  let exitDetail = "";
  child.on("error", (error) => {
    exited = true;
    exitDetail = error.message;
  });
  child.on("exit", (code, signal) => {
    exited = true;
    exitDetail = `code ${code ?? "null"}, signal ${signal ?? "none"}`;
  });
  const stop = async (): Promise<void> => {
    if (exited) return;
    try {
      if (process.platform !== "win32" && child.pid) {
        process.kill(-child.pid, "SIGTERM");
      } else {
        child.kill("SIGTERM");
      }
    } catch {
      // already gone
    }
    const deadline = Date.now() + 5000;
    while (!exited && Date.now() < deadline) {
      await new Promise((resolve) => setTimeout(resolve, 100));
    }
    if (!exited) {
      try {
        if (process.platform !== "win32" && child.pid) {
          process.kill(-child.pid, "SIGKILL");
        } else {
          child.kill("SIGKILL");
        }
      } catch {
        // already gone
      }
    }
  };
  const deadline = Date.now() + 60_000;
  while (Date.now() < deadline) {
    if (exited) {
      await stop();
      throw new Error(
        `disabled server exited early (${exitDetail}):\n${output}`,
      );
    }
    try {
      const response = await fetch(`${url}/login`);
      if (response.status === 200) return { url, stop };
    } catch {
      // not listening yet
    }
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
  await stop();
  throw new Error(`disabled server did not become ready:\n${output}`);
}

async function expectHeading(page: Page, name: string): Promise<void> {
  await expect(page.getByRole("heading", { level: 1, name })).toBeVisible();
}

test.describe("DEMO_ENABLED=0 runtime behavior", () => {
  test("demo routes are safe 404s; real auth/routes and cron continue", async ({
    page,
  }) => {
    test.setTimeout(180_000);
    const fixture = new ShowcaseRealFixture();
    const server = await startDisabledServer();
    try {
      await fixture.start();
      const user = await fixture.createUser("disabled-owner", "Real Owner");
      const org = await fixture.seedOrganization({
        name: `E2E Disabled ${fixture.id}`,
        slug: `showcase-${fixture.id}-disabled`,
        ownerId: user.id,
      });

      // Visitor root follows normal login behavior.
      await page.goto(`${server.url}/`);
      await expect(page).toHaveURL(/\/login$/);
      await expectHeading(page, "Sign in");

      // Demo lobby, workspace and API are safe 404s.
      for (const path of ["/demo", "/demo/o/harbour-supply"]) {
        const response = await page.goto(`${server.url}${path}`);
        expect(response?.status(), `${path} is 404`).toBe(404);
      }
      const notifications = await page.request.get(
        `${server.url}/demo/api/notifications`,
      );
      expect(notifications.status()).toBe(404);
      const start = await page.request.post(`${server.url}/demo/api/start`, {
        headers: {
          Origin: server.url,
          "Sec-Fetch-Site": "same-origin",
        },
        maxRedirects: 0,
      });
      expect(start.status()).toBe(404);
      const cookies = await page.context().cookies();
      expect(cookies.some((cookie) => cookie.name.includes("auth-token"))).toBe(
        false,
      );

      // Real sign-in works against the same local Auth and real workspace runs.
      const signIn = await page
        .context()
        .request.post(`${server.url}/api/test/session`, {
          data: { email: user.email, password: user.password },
        });
      expect(signIn.ok()).toBeTruthy();
      await page.goto(`${server.url}/o/${org.slug}/members`);
      await expectHeading(page, "Members");
      await expect(page.locator("[data-member-row]")).toContainText(
        "Real Owner",
      );
      await page.goto(`${server.url}/`);
      await expect(page).toHaveURL(new RegExp(`/o/${org.slug}$`));

      // A demo-only cookie jar cannot be interpreted as real authentication.
      await page.context().clearCookies();
      await page.context().addCookies([
        {
          name: "tcktr-demo-auth-token",
          value: "not-a-real-session",
          domain: "127.0.0.1",
          path: "/",
        },
      ]);
      const isolated = await page.request.get(
        `${server.url}/api/notifications`,
      );
      expect(isolated.status()).toBe(401);
      const visitorRoot = await page.request.get(`${server.url}/`, {
        maxRedirects: 0,
      });
      expect(visitorRoot.status()).toBe(307);
      expect(visitorRoot.headers().location).toContain("/login");

      // Authenticated cron keeps running with DEMO_ENABLED=0.
      const unauthorized = await page.request.get(
        `${server.url}/api/cron/demo`,
      );
      expect(unauthorized.status()).toBe(401);
      const cron = await page.request.get(`${server.url}/api/cron/demo`, {
        headers: { Authorization: `Bearer ${CRON_SECRET}` },
      });
      expect(cron.status()).toBe(200);
      expect(await cron.json()).toMatchObject({
        reaped: expect.any(Number),
        due: expect.any(Number),
      });
    } finally {
      await server.stop();
      await fixture.cleanup();
    }
  });
});
