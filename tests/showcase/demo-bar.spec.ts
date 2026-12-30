import type { Page } from "@playwright/test";
import { box } from "@/tests/support/geometry";
import { expectNoHorizontalOverflow } from "@/tests/support/rtl";
import {
  activeAssignment,
  confirmExit,
  DEMO_COOKIE,
  DIALOGS,
  expect,
  expectBackgroundInert,
  expectMinTouchTarget,
  expectNoGuide,
  expectNoResumeTour,
  expectNoTourCookie,
  expectPreGuide,
  expectResumeTourAvailable,
  expectTourFreeCookie,
  expectTourFreeViaUi,
  GUIDE,
  openExitDialog,
  openResetDialog,
  PERSONA_UI,
  resumeTourViaBar,
  setShowcaseViewport,
  startShowcase,
  test,
} from "@/tests/support/showcase";

function bar(page: Page) {
  return page.getByRole("region", { name: "Live sandbox" });
}

async function authCookieSignature(page: Page): Promise<string> {
  const cookies = await page.context().cookies();
  return cookies
    .filter((cookie) => cookie.name.startsWith("tcktr-demo-auth-token"))
    .map((cookie) => `${cookie.name}=${cookie.value}`)
    .sort()
    .join("|");
}

test.describe("showcase DemoBar", () => {
  test("shows the live time ISO sync, persona aria-pressed and real-session switches", async ({
    page,
  }) => {
    test.setTimeout(90_000);
    await setShowcaseViewport(page, "desktop");
    await startShowcase(page);
    const { customerLanding, staffLanding } = activeAssignment(page);

    const region = bar(page);
    await expect(region).toBeVisible();
    await expect(region).toContainText("Live sandbox");
    await expect(region).toContainText("Maya Chen");
    await expect(region).toContainText("Customer");

    // The visible countdown and the ISO 8601 duration on <time> agree.
    const time = await region.locator("time").evaluate((element) => ({
      text: element.textContent?.trim() ?? "",
      datetime: element.getAttribute("datetime") ?? "",
    }));
    const duration = /^PT(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?$/.exec(
      time.datetime,
    );
    expect(duration, `ISO duration datetime (${time.datetime})`).not.toBeNull();
    const seconds =
      Number(duration?.[1] ?? 0) * 3600 +
      Number(duration?.[2] ?? 0) * 60 +
      Number(duration?.[3] ?? 0);
    const [minutes, secs] = time.text.split(":").map(Number);
    expect(minutes * 60 + secs).toBe(seconds);

    for (const persona of ["customer", "agent", "owner"] as const) {
      const button = region.getByRole("button", {
        name: PERSONA_UI[persona].switchName,
      });
      await expect(button).toHaveAttribute(
        "aria-pressed",
        persona === "customer" ? "true" : "false",
      );
    }

    const mayaSession = await authCookieSignature(page);
    expect(mayaSession).not.toBe("");

    // Jordan: real session swap, staff landing and dashboard.
    await region
      .getByRole("button", { name: PERSONA_UI.agent.switchName })
      .click();
    await page.waitForURL((url) => url.pathname === staffLanding);
    await expect(
      page.getByRole("heading", { level: 1, name: "Dashboard" }),
    ).toBeVisible();
    await expect(
      bar(page).getByRole("button", { name: PERSONA_UI.agent.switchName }),
    ).toHaveAttribute("aria-pressed", "true");
    await expect(
      bar(page).getByRole("button", { name: PERSONA_UI.customer.switchName }),
    ).toHaveAttribute("aria-pressed", "false");
    await expect(bar(page)).toContainText("Jordan Blake");
    await expect(bar(page)).toContainText("Agent");
    const jordanSession = await authCookieSignature(page);
    expect(jordanSession).not.toBe(mayaSession);

    // Priya: owner landing and persona state.
    await bar(page)
      .getByRole("button", { name: PERSONA_UI.owner.switchName })
      .click();
    await page.waitForURL((url) => url.pathname === staffLanding);
    await expect(
      page.getByRole("heading", { level: 1, name: "Dashboard" }),
    ).toBeVisible();
    await expect(
      bar(page).getByRole("button", { name: PERSONA_UI.owner.switchName }),
    ).toHaveAttribute("aria-pressed", "true");
    await expect(bar(page)).toContainText("Paul Novak");
    await expect(bar(page)).toContainText("Owner");
    const priyaSession = await authCookieSignature(page);
    expect(priyaSession).not.toBe(jordanSession);

    // Back to Maya: customer landing and session.
    await bar(page)
      .getByRole("button", { name: PERSONA_UI.customer.switchName })
      .click();
    await page.waitForURL((url) => url.pathname === customerLanding);
    await expect(
      page.getByRole("heading", { level: 1, name: "Your requests" }),
    ).toBeVisible();
    await expect(
      bar(page).getByRole("button", { name: PERSONA_UI.customer.switchName }),
    ).toHaveAttribute("aria-pressed", "true");
    await expect(bar(page)).toContainText("Maya Chen");
    const mayaAgain = await authCookieSignature(page);
    expect(mayaAgain).not.toBe(priyaSession);
  });

  test("phone ribbon wraps to two rows with 44px controls and keeps identity and time visible", async ({
    page,
  }) => {
    test.setTimeout(90_000);
    await setShowcaseViewport(page, "phone");
    await startShowcase(page);

    const region = bar(page);
    await expect(region).toBeVisible();
    const state = region.getByText("Live sandbox", { exact: true });
    const viewer = region.getByText("Maya Chen", { exact: true });
    const time = region.locator("time");
    await expect(state).toBeVisible();
    await expect(viewer).toBeVisible();
    await expect(time).toBeVisible();
    await expect(region).toContainText("Customer");

    const stateBox = await box(state);
    const viewerBox = await box(viewer);
    expect(viewerBox.y).toBeGreaterThan(stateBox.y + stateBox.height - 2);

    for (const persona of ["customer", "agent", "owner"] as const) {
      await expectMinTouchTarget(
        region.getByRole("button", { name: PERSONA_UI[persona].switchName }),
      );
    }
    await expectMinTouchTarget(
      region.getByRole("button", { name: "Reset demo", exact: true }),
    );
    await expectMinTouchTarget(
      region.getByRole("button", { name: "Exit demo", exact: true }),
    );
    await expectNoHorizontalOverflow(page, 390);
  });

  test("Resume tour appears in the bar only on a FREE route with an applicable step and resumes the same URL", async ({
    page,
  }) => {
    test.setTimeout(120_000);
    await setShowcaseViewport(page, "phone");
    await startShowcase(page);
    await expectPreGuide(page);

    const { customerLanding, missionPath } = activeAssignment(page);
    const region = bar(page);
    await expect(
      region.getByRole("button", { name: GUIDE.resume, exact: true }),
    ).toHaveCount(0);

    // Skip tour sets the sticky FREE cookie and reloads the same route.
    await expectTourFreeViaUi(page, GUIDE.skip);
    await expectNoGuide(page);
    await expectResumeTourAvailable(page);
    await expectTourFreeCookie(page.context());
    const resume = region.getByRole("button", {
      name: GUIDE.resume,
      exact: true,
    });
    await expectMinTouchTarget(resume);
    const order = await region.evaluate((element) => {
      const labels = Array.from(element.querySelectorAll("button")).map(
        (button) => button.textContent?.trim() ?? "",
      );
      return {
        resume: labels.indexOf("Resume tour"),
        reset: labels.indexOf("Reset demo"),
        exit: labels.indexOf("Exit demo"),
      };
    });
    expect(order.resume).toBeGreaterThanOrEqual(0);
    expect(order.resume).toBeLessThan(order.reset);
    expect(order.reset).toBeLessThan(order.exit);
    const reset = region.getByRole("button", {
      name: "Reset demo",
      exact: true,
    });
    const exit = region.getByRole("button", {
      name: "Exit demo",
      exact: true,
    });

    // With Resume at 390 the actions move to their own full-width row so the
    // time stays on one line and the viewer label is not truncated.
    await expectNoHorizontalOverflow(page, 390);
    const state = region.getByText("Live sandbox", { exact: true });
    const time = region.locator("time");
    const viewer = region.locator("p", { hasText: "Maya Chen" }).first();
    await expect(state).toBeVisible();
    await expect(time).toBeVisible();
    await expect(viewer).toBeVisible();
    await expect(viewer).toContainText("Maya Chen");
    await expect(viewer).toContainText("Customer");

    const readability = await region.evaluate((element) => {
      const paragraphs = Array.from(element.querySelectorAll("p"));
      const measure = (node: Element | undefined) => {
        if (!node) return null;
        return {
          text: node.textContent?.trim() ?? "",
          clientWidth: node.clientWidth,
          scrollWidth: node.scrollWidth,
          height: node.getBoundingClientRect().height,
          lineHeight: Number.parseFloat(getComputedStyle(node).lineHeight),
        };
      };
      return {
        live: measure(
          paragraphs.find((node) => node.textContent?.includes("Live sandbox")),
        ),
        time: measure(element.querySelector("time")?.closest("p") ?? undefined),
        viewer: measure(
          paragraphs.find((node) => node.textContent?.includes("Maya Chen")),
        ),
      };
    });

    expect(readability.live?.text).toContain("Live sandbox");
    expect(readability.live?.scrollWidth).toBeLessThanOrEqual(
      (readability.live?.clientWidth ?? 0) + 1,
    );
    expect(readability.time?.text).toMatch(/^\d+:\d{2} left$/);
    expect(readability.time?.scrollWidth).toBeLessThanOrEqual(
      (readability.time?.clientWidth ?? 0) + 1,
    );
    expect(readability.time?.height).toBeLessThan(
      (readability.time?.lineHeight ?? 20) * 1.5,
    );
    expect(readability.viewer?.text).toContain("Maya Chen");
    expect(readability.viewer?.text).toContain("Customer");
    expect(readability.viewer?.scrollWidth).toBeLessThanOrEqual(
      (readability.viewer?.clientWidth ?? 0) + 1,
    );

    const [resumeBox, resetBox, exitBox, viewerBox] = await Promise.all([
      box(resume),
      box(reset),
      box(exit),
      box(viewer),
    ]);
    await expectMinTouchTarget(reset);
    await expectMinTouchTarget(exit);
    for (const actionBox of [resumeBox, resetBox, exitBox]) {
      expect(actionBox.y).toBeGreaterThanOrEqual(
        viewerBox.y + viewerBox.height - 1,
      );
    }
    expect(Math.abs(resumeBox.y - resetBox.y)).toBeLessThanOrEqual(1);
    expect(Math.abs(resetBox.y - exitBox.y)).toBeLessThanOrEqual(1);
    expect(resumeBox.x).toBeLessThan(resetBox.x);
    expect(resetBox.x).toBeLessThan(exitBox.x);

    await page.setViewportSize({ width: 320, height: 844 });
    await expectNoHorizontalOverflow(page, 320);
    await setShowcaseViewport(page, "phone");

    // A FREE route with no applicable tour step keeps the cookie but shows no
    // dead Resume action.
    await page.goto(customerLanding);
    await expectNoResumeTour(page);
    await expectNoGuide(page);
    await expectTourFreeCookie(page.context());

    // The mission ticket has an applicable PRE step again while still FREE.
    await page.goto(missionPath);
    await expectNoGuide(page);
    await expectResumeTourAvailable(page);
    await expectTourFreeCookie(page.context());

    const assignmentBefore = (await page.context().cookies()).find(
      (cookie) => cookie.name === DEMO_COOKIE,
    )?.value;
    const urlBefore = page.url();
    await resumeTourViaBar(page);
    await expect(page).toHaveURL(urlBefore);
    await expectPreGuide(page);
    await expectNoResumeTour(page);
    await expectNoTourCookie(page.context());
    const assignmentAfter = (await page.context().cookies()).find(
      (cookie) => cookie.name === DEMO_COOKIE,
    )?.value;
    expect(assignmentAfter).toBe(assignmentBefore);
  });

  test("Reset demo and Exit demo open alertdialogs with the background inert and aria-hidden", async ({
    page,
  }) => {
    test.setTimeout(90_000);
    await setShowcaseViewport(page, "desktop");
    await startShowcase(page);

    const resetDialog = await openResetDialog(page);
    await expect(resetDialog).toContainText(DIALOGS.reset.body);
    await expect(
      resetDialog.getByRole("button", { name: "Cancel", exact: true }),
    ).toBeVisible();
    await expect(
      resetDialog.getByRole("button", {
        name: DIALOGS.reset.confirm,
        exact: true,
      }),
    ).toBeVisible();
    await expectBackgroundInert(page);
    await page.keyboard.press("Escape");
    await expect(resetDialog).toBeHidden();
    expect(
      await page
        .locator('[aria-label="Live sandbox"]')
        .evaluate((element) => Boolean(element.closest("[inert]"))),
    ).toBe(false);

    const exitDialog = await openExitDialog(page);
    await expect(exitDialog).toContainText(DIALOGS.exit.title);
    await exitDialog
      .getByRole("button", { name: "Cancel", exact: true })
      .click();
    await expect(exitDialog).toBeHidden();

    await confirmExit(page);
    await expect(bar(page)).toHaveCount(0);
  });
});
