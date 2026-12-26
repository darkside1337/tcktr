import { waitForPageHydration } from "@/tests/support/hydration";
import {
  actionLocator,
  activeAssignment,
  addJordanInternalNote,
  assignJordanToSelf,
  cleanupContextAssignment,
  clearDemoIssuanceLedger,
  clickGuideContinue,
  confirmReset,
  DEMO_COOKIE,
  expect,
  expectPreGuide,
  expectStep1Done,
  expectStep2Done,
  expectStep3Reveal,
  expectStep4Guide,
  GUIDE,
  MISSION_SUBJECT,
  openMissionTicket,
  PERSONA_UI,
  sendJordanPublicReply,
  sendMayaReply,
  setShowcaseViewport,
  startShowcase,
  switchPersona,
  test,
} from "@/tests/support/showcase";
import { SHOWCASE_BASE_URL } from "@/tests/support/showcase-harness";

const MAYA_REPLY =
  "Thanks, Jordan. It still is not showing on my statement; could you send the reference?";
const PUBLIC_REPLY =
  "Finance confirmed the refund was issued on 18 February to the card ending 4412.";
const INTERNAL_NOTE =
  "FINANCE-INTERNAL-7Q2Z: acquirer reference missing; do not promise a date.";

test.describe("showcase mission", () => {
  test("completes the full 90-second mission under budget and enters free play", async ({
    page,
  }) => {
    test.setTimeout(180_000);
    await setShowcaseViewport(page, "desktop");
    const startedAt = Date.now();

    await startShowcase(page);
    await expectPreGuide(page);
    await sendMayaReply(page, MAYA_REPLY);
    await expectStep1Done(page);
    await clickGuideContinue(page, GUIDE.step1.continueLabel, "agent");

    await assignJordanToSelf(page);
    await sendJordanPublicReply(page, PUBLIC_REPLY);
    await addJordanInternalNote(page, INTERNAL_NOTE);
    await expectStep2Done(page);
    await clickGuideContinue(page, GUIDE.step2.continueLabel, "customer");

    await expectStep3Reveal(page);
    await clickGuideContinue(page, GUIDE.step3.continueLabel, "owner");

    await expectStep4Guide(page);
    await actionLocator(page, GUIDE.step4.explore).click();
    await expect(
      page.getByRole("heading", { level: 2, name: GUIDE.step4.title }),
    ).toHaveCount(0);
    await expect(
      page.getByRole("region", { name: "Live sandbox" }),
    ).toBeVisible();

    const elapsed = Date.now() - startedAt;
    expect(
      elapsed,
      `the full guided mission took ${elapsed}ms (budget 90s)`,
    ).toBeLessThanOrEqual(90_000);
  });

  test("Reset in the mission retires the current workspace and starts a fresh assignment", async ({
    page,
  }) => {
    test.setTimeout(180_000);
    await setShowcaseViewport(page, "desktop");
    await startShowcase(page);

    const preResetReply =
      "PRE-RESET-REPLY-7X1: please refund the February fee.";
    await sendMayaReply(page, preResetReply);
    await expectStep1Done(page);

    await confirmReset(page);
    await expectPreGuide(page);
    await expect(
      page.getByRole("heading", { level: 1, name: MISSION_SUBJECT }),
    ).toBeVisible();
    await expect(
      page.getByRole("heading", { level: 2, name: GUIDE.step1.title }),
    ).toHaveCount(0);
    await expect(page.getByText(preResetReply)).toHaveCount(0);

    // The fresh workspace is usable: a new Maya reply completes step 1 again.
    const postResetReply =
      "POST-RESET-REPLY-8Y2: could you check the refund reference?";
    await sendMayaReply(page, postResetReply);
    await expectStep1Done(page);
    await expect(
      page.getByText(postResetReply, { exact: true }).first(),
    ).toBeVisible();
  });

  test("owner removes Jordan in free play, switching behaves like the real product, and Reset restores a working assignment", async ({
    page,
  }) => {
    test.setTimeout(180_000);
    await setShowcaseViewport(page, "desktop");
    await startShowcase(page);
    await switchPersona(page, "owner");
    const { staffLanding } = activeAssignment(page);

    await page.goto(`${staffLanding}/members`);
    await waitForPageHydration(page);
    const jordanRow = page.locator("[data-member-row]", {
      hasText: PERSONA_UI.agent.name,
    });
    await expect(jordanRow).toBeVisible();
    await page
      .getByRole("button", {
        name: `Actions for ${PERSONA_UI.agent.name}`,
        exact: true,
      })
      .click();
    const menu = page.getByRole("dialog", {
      name: `Actions for ${PERSONA_UI.agent.name}`,
    });
    await expect(menu).toBeVisible();
    await menu
      .getByRole("button", { name: "Remove member", exact: true })
      .click();
    const removeDialog = page.getByRole("alertdialog", {
      name: `Remove ${PERSONA_UI.agent.name}?`,
    });
    await expect(removeDialog).toBeVisible();
    await removeDialog
      .getByRole("button", {
        name: `Remove ${PERSONA_UI.agent.name}`,
        exact: true,
      })
      .click();
    await expect(
      page.getByText(
        `${PERSONA_UI.agent.name} no longer has access. Assigned tickets are unassigned; history and past replies stay.`,
      ),
    ).toBeVisible();
    await expect(jordanRow).toContainText("Removed");

    // Switching to the removed agent mints the real session but is refused by
    // the product's normal membership/RLS path: P-21, never a permission branch.
    await page
      .getByRole("button", { name: PERSONA_UI.agent.switchName })
      .click();
    await page.waitForURL((url) => url.pathname === staffLanding);
    await expect(
      page.getByRole("heading", { name: "This page does not exist" }),
    ).toBeVisible();
    await expect(
      page.getByRole("heading", {
        level: 2,
        name: GUIDE.recovery.membership.title,
      }),
    ).toBeVisible();
    await expect(
      page.getByText(GUIDE.recovery.membership.body, { exact: true }),
    ).toBeVisible();
    await expect(
      page.getByRole("heading", { level: 1, name: "Dashboard" }),
    ).toHaveCount(0);

    // The demo bar/recovery panel offers Reset; it provisions a fresh workspace.
    await confirmReset(page);
    await expectPreGuide(page);
    await expect(
      page.getByRole("heading", { level: 1, name: MISSION_SUBJECT }),
    ).toBeVisible();
    await expect(
      page.getByRole("heading", { level: 2, name: GUIDE.step1.title }),
    ).toHaveCount(0);
    await expect(
      page.getByRole("region", { name: "Live sandbox" }),
    ).toContainText("Maya Chen");

    // Jordan exists again in the fresh organisation.
    await switchPersona(page, "agent");
    await expect(
      page.getByRole("heading", { level: 1, name: "Dashboard" }),
    ).toBeVisible();
    await expect(
      page.getByRole("heading", { name: "This page does not exist" }),
    ).toHaveCount(0);
  });

  test("two concurrent browser contexts get separate assignments and never bleed data", async ({
    browser,
    baseURL,
  }) => {
    test.setTimeout(180_000);
    const origin = baseURL ?? SHOWCASE_BASE_URL;
    const contextA = await browser.newContext({ baseURL: origin });
    const contextB = await browser.newContext({ baseURL: origin });
    const pageA = await contextA.newPage();
    const pageB = await contextB.newPage();

    try {
      await setShowcaseViewport(pageA, "desktop");
      await setShowcaseViewport(pageB, "desktop");

      await startShowcase(pageA);
      await startShowcase(pageB);
      const assignmentA = activeAssignment(pageA);
      const assignmentB = activeAssignment(pageB);
      expect(assignmentA.slug).not.toBe(assignmentB.slug);

      const cookieA = (await contextA.cookies()).find(
        (cookie) => cookie.name === DEMO_COOKIE,
      )?.value;
      const cookieB = (await contextB.cookies()).find(
        (cookie) => cookie.name === DEMO_COOKIE,
      )?.value;
      expect(cookieA).toBeDefined();
      expect(cookieB).toBeDefined();
      expect(cookieA).not.toBe(cookieB);

      const replyA = "ALPHA-CONTEXT-ONLY-9A: refund reference request.";
      const replyB = "BETA-CONTEXT-ONLY-9B: refund reference request.";
      await sendMayaReply(pageA, replyA);
      await sendMayaReply(pageB, replyB);

      await expect(
        pageA.getByText(replyA, { exact: true }).first(),
      ).toBeVisible();
      await expect(pageA.getByText(replyB)).toHaveCount(0);
      await expect(
        pageB.getByText(replyB, { exact: true }).first(),
      ).toBeVisible();
      await expect(pageB.getByText(replyA)).toHaveCount(0);

      // A's support reply stays inside A's assignment.
      await switchPersona(pageA, "agent");
      await openMissionTicket(pageA);
      const supportA = "ALPHA-SUPPORT-ONLY-9C: finance is checking.";
      await sendJordanPublicReply(pageA, supportA);
      await expect(
        pageA.getByText(supportA, { exact: true }).first(),
      ).toBeVisible();

      await pageB.goto(assignmentB.missionPath);
      await expect(
        pageB.getByRole("heading", { level: 1, name: MISSION_SUBJECT }),
      ).toBeVisible();
      await expect(
        pageB.getByText(replyB, { exact: true }).first(),
      ).toBeVisible();
      await expect(pageB.getByText(supportA)).toHaveCount(0);
      await expect(pageA.getByText(replyB)).toHaveCount(0);
    } finally {
      await cleanupContextAssignment(contextA);
      await cleanupContextAssignment(contextB);
      await clearDemoIssuanceLedger();
      await contextA.close();
      await contextB.close();
    }
  });
});
