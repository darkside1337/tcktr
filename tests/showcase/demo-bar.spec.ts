import type { Page } from "@playwright/test";
import { box } from "@/tests/support/geometry";
import { expectNoHorizontalOverflow } from "@/tests/support/rtl";
import {
  activeAssignment,
  confirmExit,
  DIALOGS,
  expect,
  expectBackgroundInert,
  expectMinTouchTarget,
  openExitDialog,
  openResetDialog,
  PERSONA_UI,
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
    .filter((cookie) => cookie.name.includes("auth-token"))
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
    await expect(bar(page)).toContainText("Priya Nair");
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
