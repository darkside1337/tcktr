import { box } from "@/tests/support/geometry";
import {
  actionLocator,
  activeAssignment,
  addJordanInternalNote,
  assignJordanToSelf,
  clickGuideContinue,
  expect,
  expectGuideHeadingOrder,
  expectStep1Done,
  expectStep2Done,
  expectStep3Reveal,
  expectStep4Guide,
  GUIDE,
  MISSION_SUBJECT,
  openMissionTicket,
  openTicketFromCustomerList,
  sendJordanPublicReply,
  sendMayaReply,
  setShowcaseViewport,
  startShowcase,
  test,
} from "@/tests/support/showcase";

const MAYA_REPLY =
  "Thanks, Jordan. Could you send me the refund reference for February?";
const JORDAN_PUBLIC_REPLY =
  "Finance confirmed the refund was issued on 18 February to the card ending 4412.";
const JORDAN_INTERNAL_NOTE =
  "FINANCE-INTERNAL-7Q2Z: acquirer reference missing; do not promise a date.";

test.describe("showcase inline guided tour", () => {
  test("renders approved steps 1-4, the RevealCard, owner evidence and real entry into free play", async ({
    page,
  }) => {
    test.setTimeout(180_000);
    await setShowcaseViewport(page, "desktop");
    await startShowcase(page);

    // Step 1: Maya replies on the real ticket; guide confirms and offers Jordan.
    await sendMayaReply(page, MAYA_REPLY);
    await expectStep1Done(page);
    await expectGuideHeadingOrder(page, MISSION_SUBJECT, GUIDE.step1.title);
    await clickGuideContinue(page, GUIDE.step1.continueLabel, "agent");

    // Step 2: Jordan self-assigns, replies publicly and adds the internal note.
    await openMissionTicket(page);
    await assignJordanToSelf(page);
    await sendJordanPublicReply(page, JORDAN_PUBLIC_REPLY);
    await addJordanInternalNote(page, JORDAN_INTERNAL_NOTE);
    await expectStep2Done(page);
    await expectGuideHeadingOrder(page, MISSION_SUBJECT, GUIDE.step2.title);
    await clickGuideContinue(page, GUIDE.step2.continueLabel, "customer");

    // Step 3: Maya's ticket shows the RevealCard instead of the TourGuide.
    await openTicketFromCustomerList(page);
    await expectStep3Reveal(page);
    await expectGuideHeadingOrder(page, MISSION_SUBJECT, GUIDE.step3.title);
    const explanationBox = await box(page.getByText(GUIDE.step3.body));
    const continueBox = await box(
      actionLocator(page, GUIDE.step3.continueLabel),
    );
    expect(
      continueBox.y,
      "Continue as Priya follows the explanation visually",
    ).toBeGreaterThanOrEqual(explanationBox.y + explanationBox.height - 2);
    await clickGuideContinue(page, GUIDE.step3.continueLabel, "owner");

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

    // Open ticket history lands on the staff ticket with the assignment event.
    const { missionPath, staffLanding } = activeAssignment(page);
    const openHistory = actionLocator(page, GUIDE.step4.openHistory);
    await expect(openHistory).toBeVisible();
    if ((await openHistory.evaluate((element) => element.tagName)) === "A") {
      await expect(openHistory).toHaveAttribute("href", missionPath);
    }
    await openHistory.click();
    await page.waitForURL((url) => url.pathname === missionPath);
    await expect(
      page.getByRole("heading", { level: 1, name: MISSION_SUBJECT }),
    ).toBeVisible();
    await expect(
      page.locator('[data-history-event="ticket.assigned"]'),
    ).toContainText("assigned the ticket to Jordan Blake");

    // Explore freely dismisses the guide and leaves the real product + bar.
    await page.goto(staffLanding);
    await expectStep4Guide(page);
    await actionLocator(page, GUIDE.step4.explore).click();
    await expect(
      page.getByRole("heading", { level: 2, name: GUIDE.step4.title }),
    ).toHaveCount(0);
    await expect(
      page.getByRole("region", { name: "Live sandbox" }),
    ).toBeVisible();
  });
});
