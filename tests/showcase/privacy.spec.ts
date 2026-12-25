import {
  addJordanInternalNote,
  assignJordanToSelf,
  clickGuideContinue,
  CUSTOMER_LANDING,
  expect,
  expectStep1Done,
  expectStep2Done,
  expectStep3Reveal,
  GUIDE,
  openMissionTicket,
  openTicketFromCustomerList,
  sendJordanPublicReply,
  sendMayaReply,
  setShowcaseViewport,
  STAFF_LANDING,
  startShowcase,
  test,
} from "@/tests/support/showcase";
import { SHOWCASE_BASE_URL } from "@/tests/support/showcase-harness";

const MAYA_REPLY =
  "Could you send me the refund reference for my February invoice?";
const PUBLIC_REPLY =
  "Finance confirmed the refund was issued on 18 February to the card ending 4412.";
const INTERNAL_NOTE =
  "INTERNAL-ONLY-7Q2Z: acquirer reference missing; do not promise a date.";

test.describe("showcase hidden note privacy", () => {
  test("Maya sees the public reply while the internal note is absent from DOM, HTML and notification payloads", async ({
    page,
  }) => {
    test.setTimeout(180_000);
    await setShowcaseViewport(page, "desktop");
    await startShowcase(page);

    await sendMayaReply(page, MAYA_REPLY);
    await expectStep1Done(page);
    await clickGuideContinue(page, GUIDE.step1.continueLabel, STAFF_LANDING);

    await openMissionTicket(page);
    await assignJordanToSelf(page);
    await sendJordanPublicReply(page, PUBLIC_REPLY);
    await addJordanInternalNote(page, INTERNAL_NOTE);
    await expectStep2Done(page);
    await clickGuideContinue(page, GUIDE.step2.continueLabel, CUSTOMER_LANDING);

    await openTicketFromCustomerList(page);
    await expectStep3Reveal(page);

    // The public reply reaches Maya's thread...
    await expect(
      page.getByText(PUBLIC_REPLY, { exact: true }).first(),
    ).toBeVisible();
    // ...while the internal note never appears in Maya's DOM or HTML.
    await expect(page.locator('[data-visibility="internal"]')).toHaveCount(0);
    await expect(page.getByText(/INTERNAL-ONLY-7Q2Z/)).toHaveCount(0);
    await expect(page.getByText("Only staff can see this")).toHaveCount(0);
    expect(await page.content()).not.toContain("INTERNAL-ONLY-7Q2Z");

    // Nor does any notification payload sent to Maya's session carry it.
    const notificationsResponse = await page
      .context()
      .request.get(
        `${SHOWCASE_BASE_URL}/api/notifications?resource=list&limit=30`,
        { failOnStatusCode: false },
      );
    expect(notificationsResponse.status()).toBe(200);
    const payload = await notificationsResponse.text();
    expect(payload).not.toContain("INTERNAL-ONLY-7Q2Z");
    expect(payload).not.toContain("acquirer reference missing");

    const bell = page.getByRole("button", { name: /^Notifications,/ }).first();
    await expect(bell).toBeVisible();
    await bell.click();
    const panel = page.getByRole("dialog", { name: /^Notifications/ });
    await expect(panel).toBeVisible();
    await expect(panel).not.toContainText("INTERNAL-ONLY-7Q2Z");
    await page.keyboard.press("Escape");
  });
});
