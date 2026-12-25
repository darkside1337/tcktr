import type { APIRequestContext } from "@playwright/test";
import { expectNoHorizontalOverflow } from "@/tests/support/rtl";
import {
  activeAssignment,
  clearDemoIssuanceLedger,
  createApiAssignment,
  DEMO_COOKIE,
  demoOriginHeaders,
  expireActiveDemoAssignments,
  exitApiAssignment,
  expect,
  expectMinTouchTarget,
  isDemoAssignmentSlug,
  LOBBY,
  LOBBY_PATH,
  missionSlugFromPath,
  setShowcaseViewport,
  startShowcase,
  test,
} from "@/tests/support/showcase";
import { SHOWCASE_BASE_URL } from "@/tests/support/showcase-harness";

// Showcase lobby: SH-01 (desktop) and SH-02 (phone), POST-only start, and the
// reachable unavailable states (busy/expired). The paused StateSurface
// requires the DEMO_ENABLED=0 kill switch, which removes the lobby/routes on
// this DEMO_ENABLED=1 showcase server; WP-UI-WIRING state tests cover it.

function normalizedText(value: string): string {
  return value.replace(/\s+/g, " ").trim();
}

test.describe("showcase lobby", () => {
  test("desktop and phone render the approved copy, real links, ordered outline, skip link and phone targets", async ({
    page,
  }) => {
    for (const viewport of ["desktop", "phone"] as const) {
      await setShowcaseViewport(page, viewport);
      await page.goto(LOBBY_PATH);

      await expect(
        page.getByRole("heading", { level: 1, name: LOBBY.title }),
      ).toBeVisible();
      await expect(page.getByText(LOBBY.eyebrow)).toBeVisible();
      await expect(page.getByText(LOBBY.lead)).toBeVisible();
      await expect(page.getByText(LOBBY.caption)).toBeVisible();

      // One primary CTA, named exactly as the approved frame.
      const cta = page.getByRole("button", { name: LOBBY.cta, exact: true });
      await expect(cta).toHaveCount(1);
      await expect(cta).toBeVisible();
      await expect(page.getByRole("link", { name: LOBBY.cta })).toHaveCount(0);

      // Real destinations for Architecture, Tests, ADRs, Design system and
      // the source repository.
      const nav = page.getByRole("navigation", { name: "Project links" });
      await expect(nav).toBeVisible();
      for (const [label, href] of Object.entries(LOBBY.nav)) {
        const link = nav.getByRole("link", { name: label, exact: true });
        await expect(link).toBeVisible();
        await expect(link).toHaveAttribute("href", href);
      }
      const source = page.getByRole("link", {
        name: new RegExp(`^${LOBBY.sourceLabel}`),
      });
      await expect(source).toBeVisible();
      await expect(source).toHaveAttribute("href", LOBBY.source);
      await expect(
        page.getByRole("link", { name: "Tcktr home" }),
      ).toHaveAttribute("href", "/");

      // Ordered tour outline with the three approved stops.
      const outline = page.getByRole("list", { name: LOBBY.outlineLabel });
      await expect(outline).toBeVisible();
      expect(await outline.evaluate((element) => element.tagName)).toBe("OL");
      const items = outline.locator(":scope > li");
      await expect(items).toHaveCount(LOBBY.outline.length);
      for (const [index, expected] of LOBBY.outline.entries()) {
        expect(normalizedText(await items.nth(index).innerText())).toContain(
          expected,
        );
      }

      // Proof copy carries the cleanup-sweep wording and all three claims.
      for (const proof of LOBBY.proof) {
        await expect(
          page.getByText(proof.title, { exact: true }),
        ).toBeVisible();
        await expect(page.getByText(proof.body, { exact: true })).toBeVisible();
      }

      // Skip link is the first focus stop and targets the main landmark.
      const skip = page.getByRole("link", {
        name: LOBBY.skip,
        exact: true,
      });
      await expect(skip).toHaveAttribute("href", "#main");
      await page.keyboard.press("Tab");
      await expect(skip).toBeFocused();
      await expect(skip).toBeVisible();

      if (viewport === "phone") {
        await expectNoHorizontalOverflow(page, 390);
        await expectMinTouchTarget(cta);
        for (const label of Object.keys(LOBBY.nav)) {
          await expectMinTouchTarget(
            nav.getByRole("link", { name: label, exact: true }),
          );
        }
        await expectMinTouchTarget(source);
      }
    }
  });

  test("GET /api/demo/start is rejected without provisioning; the CTA POST creates an assignment and redirects to TCK-1046", async ({
    page,
  }) => {
    const getResponse = await page
      .context()
      .request.get(`${SHOWCASE_BASE_URL}/api/demo/start`, {
        headers: demoOriginHeaders(),
        maxRedirects: 0,
        failOnStatusCode: false,
      });
    expect(getResponse.status()).toBe(405);
    expect(getResponse.headers().location).toBeUndefined();
    expect(getResponse.headers()["set-cookie"] ?? "").not.toContain(
      DEMO_COOKIE,
    );
    const cookiesAfterGet = await page.context().cookies();
    expect(cookiesAfterGet.some((cookie) => cookie.name === DEMO_COOKIE)).toBe(
      false,
    );

    await page.goto(LOBBY_PATH);
    await expect(page.locator('[aria-label="Live sandbox"]')).toHaveCount(0);

    // The first real start succeeds: the rejected GET consumed no slot and
    // created no assignment.
    await setShowcaseViewport(page, "desktop");
    await startShowcase(page);
    const { missionPath } = activeAssignment(page);
    await expect(page).toHaveURL((url) => url.pathname === missionPath);
    await expect(page.locator('[aria-label="Live sandbox"]')).toBeVisible();
  });

  test("busy lobby shows the approved all-demos-busy StateSurface with no-store", async ({
    page,
    playwright,
  }) => {
    test.setTimeout(180_000);
    const contexts: APIRequestContext[] = [];
    try {
      for (let index = 0; index < 8; index += 1) {
        const context = await playwright.request.newContext({
          baseURL: SHOWCASE_BASE_URL,
        });
        contexts.push(context);
        const started = await createApiAssignment(context);
        expect([302, 303, 307]).toContain(started.status);
        const location = new URL(
          started.headers.location ?? "",
          SHOWCASE_BASE_URL,
        ).pathname;
        const slug = missionSlugFromPath(location);
        expect(
          slug,
          `API start ${index + 1} redirects to a Harbour Supply mission path (${location})`,
        ).not.toBeNull();
        if (!slug) {
          throw new Error(`Unexpected start redirect location: ${location}`);
        }
        expect(
          isDemoAssignmentSlug(slug),
          `API start ${index + 1} slug is a Harbour Supply slug (${slug})`,
        ).toBe(true);
        expect(started.headers["cache-control"] ?? "").toContain("no-store");
      }

      await setShowcaseViewport(page, "desktop");
      await page.goto(LOBBY_PATH);
      const startResponses: Array<{
        status: number;
        headers: Record<string, string>;
      }> = [];
      const onResponse = (response: import("@playwright/test").Response) => {
        if (new URL(response.url()).pathname === "/api/demo/start") {
          startResponses.push({
            status: response.status(),
            headers: response.headers(),
          });
        }
      };
      page.on("response", onResponse);
      try {
        await page.getByRole("button", { name: LOBBY.cta }).click();
        await expect(
          page.getByRole("heading", { name: "All demos are busy" }),
        ).toBeVisible();
      } finally {
        page.off("response", onResponse);
      }

      await expect(
        page.getByText(
          "Every live workspace is private while it runs. Try again in a short while.",
        ),
      ).toBeVisible();
      await expect(
        page.getByRole("navigation", { name: "Project links" }),
      ).toBeVisible();
      expect(startResponses.at(-1)?.headers["cache-control"] ?? "").toContain(
        "no-store",
      );
      const cookie = (await page.context().cookies()).find(
        (candidate) => candidate.name === DEMO_COOKIE,
      );
      expect(cookie).toBeUndefined();
    } finally {
      for (const context of contexts) {
        try {
          await exitApiAssignment(context);
        } finally {
          await context.dispose();
        }
      }
      await clearDemoIssuanceLedger();
    }
  });

  test("an expired assignment returns to the lobby expired StateSurface", async ({
    page,
  }) => {
    test.setTimeout(90_000);
    await setShowcaseViewport(page, "desktop");
    await startShowcase(page);
    const { missionPath } = activeAssignment(page);
    await expireActiveDemoAssignments();

    await page.goto(missionPath);
    await expect(
      page.getByRole("heading", { name: "This workspace has expired" }),
    ).toBeVisible({ timeout: 15_000 });
    await expect(
      page.getByText(
        "Demo workspaces are short-lived. Start a fresh one to continue the tour.",
      ),
    ).toBeVisible();
  });
});
