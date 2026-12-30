import { box } from "@/tests/support/geometry";
import {
  actionLocator,
  activeAssignment,
  addJordanInternalNote,
  assignJordanToSelf,
  clickGuideContinue,
  closeMissionTicket,
  confirmReset,
  DIALOGS,
  demoOriginHeaders,
  expect,
  expireActiveDemoAssignments,
  expectGuideHeadingOrder,
  expectNoGuide,
  expectNoResumeTour,
  expectNoTourCookie,
  expectPreGuide,
  expectRecoveryPanel,
  expectResumeTourAvailable,
  expectStep1Done,
  expectStep2Blocked,
  expectStep2Checklist,
  expectStep2Done,
  expectStep2NotePending,
  expectStep2Pending,
  expectStep3Reveal,
  expectStep4AwaitingMaya,
  expectStep4Guide,
  expectStep4MissingNote,
  expectTourFreeCookie,
  expectTourFreeViaUi,
  GUIDE,
  MISSION_SUBJECT,
  openMissionTicket,
  openTicketFromCustomerList,
  resumeTourViaBar,
  sendJordanPublicReply,
  sendMayaReply,
  setShowcaseViewport,
  startShowcase,
  switchPersona,
  test,
  TOUR_EXPIRY_ANNOUNCEMENT,
  tourCookie,
} from "@/tests/support/showcase";
import { SHOWCASE_BASE_URL } from "@/tests/support/showcase-harness";

const MAYA_REPLY =
  "Thanks, Jordan. Could you send me the refund reference for February?";
const JORDAN_PUBLIC_REPLY =
  "Finance confirmed the refund was issued on 18 February to the card ending 4412.";
const JORDAN_INTERNAL_NOTE =
  "FINANCE-INTERNAL-7Q2Z: acquirer reference missing; do not promise a date.";

test.describe("showcase inline guided tour", () => {
  test("renders PRE, live steps 1-4, the note-neutral RevealCard, ready receipt and free play", async ({
    page,
  }) => {
    test.setTimeout(180_000);
    await setShowcaseViewport(page, "desktop");
    await startShowcase(page);

    // PRE: Maya lands on the mission ticket with a quiet prompt, not a Continue.
    await expectPreGuide(page);
    await expectGuideHeadingOrder(page, MISSION_SUBJECT, GUIDE.pre.title);

    // Step 1: Maya replies on the real ticket; guide confirms and offers Jordan.
    await sendMayaReply(page, MAYA_REPLY);
    await expectStep1Done(page);
    await expectGuideHeadingOrder(page, MISSION_SUBJECT, GUIDE.step1.title);

    // Continue focus strips only the tour hint and preserves other params.
    const { missionPath, staffLanding } = activeAssignment(page);
    await page.goto(`${missionPath}?tour=continue&keep=1`);
    await expect(page.locator("#tk-tour-title")).toBeFocused();
    const focusedUrl = new URL(page.url());
    expect(focusedUrl.searchParams.get("keep")).toBe("1");
    expect(focusedUrl.searchParams.has("tour")).toBe(false);
    await expectStep1Done(page);
    await clickGuideContinue(page, GUIDE.step1.continueLabel, "agent", {
      focusId: "tk-tour-title",
    });
    expect(new URL(page.url()).pathname).toBe(missionPath);

    // Step 2: live checklist starts pending, ticks each real row, then unlocks.
    await expectStep2Pending(page);
    await expectGuideHeadingOrder(page, MISSION_SUBJECT, GUIDE.step2.title);
    await assignJordanToSelf(page);
    await expectStep2Checklist(page, {
      assigned: true,
      replied: "pending",
      noted: false,
      continueEnabled: false,
    });
    await sendJordanPublicReply(page, JORDAN_PUBLIC_REPLY);
    await expectStep2Checklist(page, {
      assigned: true,
      replied: "done",
      noted: false,
      continueEnabled: false,
    });
    await addJordanInternalNote(page, JORDAN_INTERNAL_NOTE);
    await expectStep2Done(page);
    await expectGuideHeadingOrder(page, MISSION_SUBJECT, GUIDE.step2.title);
    await clickGuideContinue(page, GUIDE.step2.continueLabel, "customer", {
      focusId: "tk-reveal-title",
    });

    // Step 3: Maya's ticket shows the truthful note-neutral RevealCard.
    await expectStep3Reveal(page);
    await expectGuideHeadingOrder(page, MISSION_SUBJECT, GUIDE.step3.title);
    const explanationBox = await box(
      page.getByText(GUIDE.step3.body, { exact: true }),
    );
    const continueBox = await box(
      actionLocator(page, GUIDE.step3.continueLabel),
    );
    expect(
      continueBox.y,
      "Continue as Paul follows the explanation visually",
    ).toBeGreaterThanOrEqual(explanationBox.y + explanationBox.height - 2);
    await clickGuideContinue(page, GUIDE.step3.continueLabel, "owner", {
      focusId: "tk-tour-title",
    });

    // Step 4: owner dashboard counts and TCK-1046 evidence rows.
    await expect(
      page.getByRole("heading", { level: 1, name: "Dashboard" }),
    ).toBeVisible();
    await expect(page.getByText("10 tickets", { exact: true })).toBeVisible();
    const assignedToYou = page
      .locator("[data-stat-card]")
      .filter({ hasText: "Assigned to you" });
    await expect(assignedToYou).toHaveCount(1);
    await expect(assignedToYou).toContainText("of 10 tickets");
    expect(
      await assignedToYou.evaluate(
        (element) => element.firstElementChild?.textContent,
      ),
    ).toBe("1");
    const unassigned = page
      .locator("[data-stat-card]")
      .filter({ hasText: "Unassigned" });
    await expect(unassigned).toHaveCount(1);
    expect(
      await unassigned.evaluate(
        (element) => element.firstElementChild?.textContent,
      ),
    ).toBe("3");

    await expectStep4Guide(page);
    await expectGuideHeadingOrder(page, "Dashboard", GUIDE.step4.title);

    // Open ticket history stays in the receipt loop and never revives S2.
    const openHistory = actionLocator(page, GUIDE.step4.openHistory);
    await openHistory.click();
    await page.waitForURL((url) => url.pathname === missionPath);
    await expect(
      page.getByRole("heading", { level: 1, name: MISSION_SUBJECT }),
    ).toBeVisible();
    await expect(
      page.locator('[data-history-event="ticket.assigned"]'),
    ).toContainText("assigned the ticket to Jordan Blake");
    await expectNoGuide(page);
    await expect(
      page.getByRole("heading", { level: 2, name: GUIDE.step2.title }),
    ).toHaveCount(0);
    expect(await tourCookie(page.context())).toBeUndefined();

    // Returning to the dashboard still shows the earned receipt.
    await page.goto(staffLanding);
    await expectStep4Guide(page);

    // Explore freely sets the sticky FREE cookie on the same URL with Resume.
    await expectTourFreeViaUi(page, GUIDE.step4.explore);
    await expectResumeTourAvailable(page);
    const freeCookie = await expectTourFreeCookie(page.context());
    await page.reload();
    await expectNoGuide(page);
    await expectResumeTourAvailable(page);
    expect((await expectTourFreeCookie(page.context())).value).toBe(
      freeCookie.value,
    );
    await resumeTourViaBar(page);
    await expectStep4Guide(page);
    await expectNoResumeTour(page);
  });

  test("blocks Jordan before Maya's reply and progresses the live checklist from pending to enabled", async ({
    page,
  }) => {
    test.setTimeout(180_000);
    await setShowcaseViewport(page, "desktop");
    await startShowcase(page);

    // Jordan opens the mission early from the ribbon before Maya replies.
    await switchPersona(page, "agent");
    await openMissionTicket(page);
    await expectStep2Blocked(page);
    await expectGuideHeadingOrder(
      page,
      MISSION_SUBJECT,
      GUIDE.step2.blockedTitle,
    );

    // Continue as Maya returns to Maya's mission ticket (PRE, no reply yet).
    await clickGuideContinue(page, GUIDE.step2.continueLabel, "customer", {
      focusId: "tk-tour-title",
    });
    expect(new URL(page.url()).pathname).toBe(
      activeAssignment(page).missionPath,
    );
    await expectPreGuide(page);

    await sendMayaReply(page, MAYA_REPLY);
    await expectStep1Done(page);
    await clickGuideContinue(page, GUIDE.step1.continueLabel, "agent", {
      focusId: "tk-tour-title",
    });
    await expectStep2Pending(page);
    await expectGuideHeadingOrder(page, MISSION_SUBJECT, GUIDE.step2.title);

    await assignJordanToSelf(page);
    await expectStep2Checklist(page, {
      assigned: true,
      replied: "pending",
      noted: false,
      continueEnabled: false,
    });
    await sendJordanPublicReply(page, JORDAN_PUBLIC_REPLY);
    await expectStep2Checklist(page, {
      assigned: true,
      replied: "done",
      noted: false,
      continueEnabled: false,
    });
    await addJordanInternalNote(page, JORDAN_INTERNAL_NOTE);
    await expectStep2Done(page);
  });

  test("keeps S3 note-neutral for a skipped note and guides S4 from missing note to ready receipt", async ({
    page,
  }) => {
    test.setTimeout(180_000);
    await setShowcaseViewport(page, "desktop");
    await startShowcase(page);

    await sendMayaReply(page, MAYA_REPLY);
    await expectStep1Done(page);
    await clickGuideContinue(page, GUIDE.step1.continueLabel, "agent", {
      focusId: "tk-tour-title",
    });
    await expectStep2Pending(page);

    // Jordan assigns and replies publicly but skips the internal note.
    await assignJordanToSelf(page);
    await sendJordanPublicReply(page, JORDAN_PUBLIC_REPLY);
    await expectStep2NotePending(page);

    // DemoBar switch to Maya, then the real customer list row opens TCK-1046.
    await switchPersona(page, "customer");
    await openTicketFromCustomerList(page);
    await expectStep3Reveal(page);
    await expect(
      page.getByText("Jordan Blake added an internal note (staff only)"),
    ).toHaveCount(0);

    // Paul's receipt is not ready: the next step names the missing note.
    await clickGuideContinue(page, GUIDE.step3.continueLabel, "owner", {
      focusId: "tk-tour-title",
    });
    await expectStep4MissingNote(page);
    await expectGuideHeadingOrder(page, "Dashboard", GUIDE.step4.nextTitle);

    // Continue as Jordan opens the mission ticket with only the note pending.
    await clickGuideContinue(page, GUIDE.step1.continueLabel, "agent", {
      focusId: "tk-tour-title",
    });
    await expectStep2NotePending(page);
    await expectGuideHeadingOrder(page, MISSION_SUBJECT, GUIDE.step2.title);
    await addJordanInternalNote(page, JORDAN_INTERNAL_NOTE);
    await expectStep2Done(page);

    // Finish through the guide flow to the complete receipt.
    await clickGuideContinue(page, GUIDE.step2.continueLabel, "customer", {
      focusId: "tk-reveal-title",
    });
    await expectStep3Reveal(page);
    await clickGuideContinue(page, GUIDE.step3.continueLabel, "owner", {
      focusId: "tk-tour-title",
    });
    await expectStep4Guide(page);
    await expect(page.getByText(GUIDE.step4.nextTitle)).toHaveCount(0);
  });

  test("early Priya from the ribbon gets awaiting-Maya guidance and returns to Maya's ticket", async ({
    page,
  }) => {
    test.setTimeout(180_000);
    await setShowcaseViewport(page, "desktop");
    await startShowcase(page);
    await expectPreGuide(page);

    await switchPersona(page, "owner");
    await expectStep4AwaitingMaya(page);
    await expectGuideHeadingOrder(
      page,
      "Dashboard",
      GUIDE.step4.awaitingMayaTitle,
    );

    await clickGuideContinue(page, GUIDE.step2.continueLabel, "customer", {
      focusId: "tk-tour-title",
    });
    expect(new URL(page.url()).pathname).toBe(
      activeAssignment(page).missionPath,
    );
    await expectPreGuide(page);
    await expectGuideHeadingOrder(page, MISSION_SUBJECT, GUIDE.pre.title);
    await expect(
      page.getByRole("heading", { level: 1, name: "Dashboard" }),
    ).toHaveCount(0);
  });

  test("sticky FREE survives navigation, reload and persona switches with Resume only where applicable", async ({
    page,
  }) => {
    test.setTimeout(180_000);
    await setShowcaseViewport(page, "desktop");
    await startShowcase(page);
    await expectPreGuide(page);

    await expectTourFreeViaUi(page, GUIDE.skip);
    const freeCookie = await expectTourFreeCookie(page.context());
    await expectResumeTourAvailable(page);

    await page.reload();
    await expectNoGuide(page);
    await expectResumeTourAvailable(page);
    expect((await expectTourFreeCookie(page.context())).value).toBe(
      freeCookie.value,
    );

    const { customerLanding, missionPath } = activeAssignment(page);
    await page.goto(customerLanding);
    await expectNoGuide(page);
    await expectNoResumeTour(page);
    await page.goto(missionPath);
    await expectNoGuide(page);
    await expectResumeTourAvailable(page);
    expect((await expectTourFreeCookie(page.context())).value).toBe(
      freeCookie.value,
    );

    await switchPersona(page, "agent");
    await expectNoGuide(page);
    await expectNoResumeTour(page);
    await openMissionTicket(page);
    await expectNoGuide(page);
    await expectResumeTourAvailable(page);
    expect((await expectTourFreeCookie(page.context())).value).toBe(
      freeCookie.value,
    );
    await resumeTourViaBar(page);
    await expectStep2Blocked(page);
    await expectNoTourCookie(page.context());
    await expectNoResumeTour(page);

    // ?tour=free is only a one-page override: no cookie, no Resume.
    await confirmReset(page);
    await expectPreGuide(page);
    const fresh = activeAssignment(page);
    await page.goto(`${fresh.missionPath}?tour=free`);
    await expectNoGuide(page);
    await expectNoResumeTour(page);
    await expectNoTourCookie(page.context());
    await page.goto(fresh.missionPath);
    await expectPreGuide(page);

    // Reset clears sticky FREE and starts fresh at PRE.
    await expectTourFreeViaUi(page, GUIDE.skip);
    await expectResumeTourAvailable(page);
    await confirmReset(page);
    await expectPreGuide(page);
    await expectNoResumeTour(page);
    await expectNoTourCookie(page.context());
  });

  test("Resume tour appears after client navigation to the mission ticket while FREE", async ({
    page,
  }) => {
    test.setTimeout(90_000);
    await setShowcaseViewport(page, "desktop");
    await startShowcase(page);
    await expectTourFreeViaUi(page, GUIDE.skip);
    await expectResumeTourAvailable(page);

    const { customerLanding } = activeAssignment(page);
    await page.goto(customerLanding);
    await expectNoResumeTour(page);
    await openTicketFromCustomerList(page);
    await expectResumeTourAvailable(page);
  });

  test("back, forward and router navigation after switching to Maya never expose stale staff or owner data", async ({
    page,
  }) => {
    test.setTimeout(180_000);
    await setShowcaseViewport(page, "desktop");
    await startShowcase(page);
    await sendMayaReply(page, MAYA_REPLY);
    await expectStep1Done(page);
    await clickGuideContinue(page, GUIDE.step1.continueLabel, "agent", {
      focusId: "tk-tour-title",
    });
    await expectStep2Pending(page);
    await assignJordanToSelf(page);
    await sendJordanPublicReply(page, JORDAN_PUBLIC_REPLY);
    await addJordanInternalNote(page, JORDAN_INTERNAL_NOTE);
    await expectStep2Done(page);
    await clickGuideContinue(page, GUIDE.step2.continueLabel, "customer", {
      focusId: "tk-reveal-title",
    });
    await expectStep3Reveal(page);
    await clickGuideContinue(page, GUIDE.step3.continueLabel, "owner", {
      focusId: "tk-tour-title",
    });
    await expectStep4Guide(page);

    const { missionPath, customerLanding, staffLanding } =
      activeAssignment(page);
    await switchPersona(page, "customer");
    await expect(
      page.getByRole("heading", { level: 1, name: "Your requests" }),
    ).toBeVisible();
    await expectNoGuide(page);
    for (const forbidden of [
      JORDAN_INTERNAL_NOTE,
      "Only staff can see this",
      "10 tickets",
    ]) {
      await expect(page.getByText(forbidden)).toHaveCount(0);
    }
    await expect(
      page.getByRole("heading", { level: 1, name: "Dashboard" }),
    ).toHaveCount(0);
    expect(await page.content()).not.toContain("FINANCE-INTERNAL-7Q2Z");

    await openTicketFromCustomerList(page);
    await expectStep3Reveal(page);
    await expect(page.locator('[data-visibility="internal"]')).toHaveCount(0);
    await expect(page.getByText(JORDAN_INTERNAL_NOTE)).toHaveCount(0);
    await expect(
      page.getByRole("heading", { level: 2, name: GUIDE.step2.title }),
    ).toHaveCount(0);
    expect(await page.content()).not.toContain("FINANCE-INTERNAL-7Q2Z");

    await page.goBack();
    await page.waitForURL(
      (url) => url.pathname === customerLanding.split("?")[0],
    );
    await expect(
      page.getByRole("heading", { level: 1, name: "Your requests" }),
    ).toBeVisible();
    await expectNoGuide(page);
    expect(await page.content()).not.toContain("FINANCE-INTERNAL-7Q2Z");

    await page.goForward();
    await page.waitForURL((url) => url.pathname === missionPath);
    await expectStep3Reveal(page);
    await expect(page.getByText(JORDAN_INTERNAL_NOTE)).toHaveCount(0);
    expect(await page.content()).not.toContain("FINANCE-INTERNAL-7Q2Z");

    // The old owner dashboard URL under Maya's session redirects safely.
    await page.goto(`${staffLanding}?tour=continue`);
    await page.waitForURL(
      (url) =>
        url.pathname === "/demo/o/" + activeAssignment(page).slug + "/tickets",
    );
    await expect(
      page.getByRole("heading", { level: 1, name: "Your requests" }),
    ).toBeVisible();
    await expect(
      page.getByRole("heading", { level: 1, name: "Dashboard" }),
    ).toHaveCount(0);
    await expect(page.getByText("10 tickets", { exact: true })).toHaveCount(0);
    await expectNoGuide(page);
    expect(await page.content()).not.toContain("FINANCE-INTERNAL-7Q2Z");
  });

  test("expiry at 0:00 announces once, disables actions, redirects once and rejects mutations", async ({
    page,
  }) => {
    test.setTimeout(180_000);
    await setShowcaseViewport(page, "desktop");
    await page.clock.install({ time: new Date() });
    await startShowcase(page);

    const bar = page.getByRole("region", { name: "Live sandbox" });
    const timeText = (await bar.locator("time").textContent())?.trim() ?? "";
    const [minutes, secs] = timeText.split(":").map(Number);
    const remaining = minutes * 60 + secs;
    expect(remaining, "the demo countdown is visible").toBeGreaterThan(0);
    const now = await page.evaluate(() => Date.now());

    const expiredNavigationUrls: string[] = [];
    page.on("request", (request) => {
      if (
        !request.isNavigationRequest() ||
        request.frame() !== page.mainFrame()
      ) {
        return;
      }
      const url = new URL(request.url());
      if (
        url.pathname === "/demo" &&
        url.searchParams.get("demo") === "expired"
      ) {
        expiredNavigationUrls.push(request.url());
      }
    });

    await page.clock.runFor(remaining * 1000);
    await page.clock.pauseAt(now + remaining * 1000 + 100);

    const announcement = page
      .getByRole("status")
      .filter({ hasText: TOUR_EXPIRY_ANNOUNCEMENT });
    await expect(announcement).toHaveCount(1);
    await expect(
      bar.getByRole("button", { name: "Reset demo", exact: true }),
    ).toBeDisabled();
    await expect(
      bar.getByRole("button", { name: "Exit demo", exact: true }),
    ).toBeDisabled();
    await expect(
      bar.getByRole("button", { name: "Switch to Jordan Blake, agent" }),
    ).toBeDisabled();
    await expect(actionLocator(page, GUIDE.skip)).toBeDisabled();

    await page.clock.runFor(600);
    await page.waitForURL(
      (url) =>
        url.pathname === "/demo" && url.searchParams.get("demo") === "expired",
    );
    await expect(
      page.getByRole("heading", { name: "This workspace has expired" }),
    ).toBeVisible();
    expect(expiredNavigationUrls).toHaveLength(1);

    await expireActiveDemoAssignments();
    const formHeaders = {
      ...demoOriginHeaders(),
      "Content-Type": "application/x-www-form-urlencoded",
    };
    const rejectedSwitch = await page.request.post(
      `${SHOWCASE_BASE_URL}/demo/api/switch`,
      {
        headers: formHeaders,
        data: "persona=agent&intent=mission",
        maxRedirects: 0,
        failOnStatusCode: false,
      },
    );
    expect(rejectedSwitch.status()).toBe(303);
    expect(rejectedSwitch.headers().location).toBe("/demo?demo=expired");
    const rejectedReset = await page.request.post(
      `${SHOWCASE_BASE_URL}/demo/api/reset`,
      {
        headers: formHeaders,
        maxRedirects: 0,
        failOnStatusCode: false,
      },
    );
    expect(rejectedReset.status()).toBe(303);
    expect(rejectedReset.headers().location).toBe("/demo?demo=expired");
  });

  test("closed mission ticket shows a neutral recovery panel with Reset and Exit confirmations", async ({
    page,
  }) => {
    test.setTimeout(180_000);
    await setShowcaseViewport(page, "desktop");
    await startShowcase(page);
    const { slug, missionPath } = activeAssignment(page);
    await closeMissionTicket(slug);
    await page.goto(missionPath);

    await expect(
      page.getByRole("heading", { level: 1, name: MISSION_SUBJECT }),
    ).toBeVisible();
    const panel = await expectRecoveryPanel(page, "closed");
    await expectGuideHeadingOrder(
      page,
      MISSION_SUBJECT,
      GUIDE.recovery.closed.title,
    );

    await panel
      .getByRole("button", { name: "Reset demo", exact: true })
      .click();
    const resetDialog = page.getByRole("alertdialog", {
      name: DIALOGS.reset.title,
    });
    await expect(resetDialog).toBeVisible();
    await expect(resetDialog).toContainText(DIALOGS.reset.body);
    await page.keyboard.press("Escape");
    await expect(resetDialog).toBeHidden();

    await panel.getByRole("button", { name: "Exit demo", exact: true }).click();
    const exitDialog = page.getByRole("alertdialog", {
      name: DIALOGS.exit.title,
    });
    await expect(exitDialog).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(exitDialog).toBeHidden();
  });
});
