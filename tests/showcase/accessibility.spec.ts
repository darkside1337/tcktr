import { expectNoBlockingAxe } from "@/tests/support/axe";
import { box, settle } from "@/tests/support/geometry";
import { ARABIC_LOCALE } from "@/tests/support/i18n";
import {
  expectDocumentDirection,
  expectNoHorizontalOverflow,
  setLocale,
} from "@/tests/support/rtl";
import {
  addJordanInternalNote,
  assignJordanToSelf,
  clickGuideContinue,
  CUSTOMER_LANDING,
  expect,
  expectAxeAtBothWidths,
  expectMinTouchTarget,
  expectStep1Done,
  expectStep2Done,
  expectStep3Reveal,
  expectStep4Guide,
  GUIDE,
  LOBBY_PATH,
  openMissionTicket,
  openResetDialog,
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
  "FINANCE-INTERNAL-7Q2Z: acquirer reference missing; do not promise a date.";

test.describe("showcase accessibility", () => {
  test("lobby is axe-clean at 1440x900 and 390x844", async ({ page }) => {
    for (const viewport of ["desktop", "phone"] as const) {
      await setShowcaseViewport(page, viewport);
      await page.goto(LOBBY_PATH);
      await settle(page);
      await expectNoBlockingAxe(page);
      if (viewport === "phone") {
        await expectNoHorizontalOverflow(page, 390);
      }
    }
  });

  test("mission surfaces are axe-clean at 1440x900 and 390x844 with phone touch targets", async ({
    page,
  }) => {
    test.setTimeout(240_000);
    await setShowcaseViewport(page, "desktop");
    await startShowcase(page);

    await sendMayaReply(page, MAYA_REPLY);
    await expectStep1Done(page);
    await expectAxeAtBothWidths(page);

    await setShowcaseViewport(page, "desktop");
    await clickGuideContinue(page, GUIDE.step1.continueLabel, STAFF_LANDING);
    await openMissionTicket(page);
    await assignJordanToSelf(page);
    await sendJordanPublicReply(page, PUBLIC_REPLY);
    await addJordanInternalNote(page, INTERNAL_NOTE);
    await expectStep2Done(page);
    await expectAxeAtBothWidths(page);

    await setShowcaseViewport(page, "desktop");
    await clickGuideContinue(page, GUIDE.step2.continueLabel, CUSTOMER_LANDING);
    await openTicketFromCustomerList(page);
    await expectStep3Reveal(page);
    await expectAxeAtBothWidths(page);

    // Phone RevealCard: proof links are 44px targets and Continue as Priya is
    // full-width after the explanation.
    await setShowcaseViewport(page, "phone");
    await expectNoHorizontalOverflow(page, 390);
    const proofLinks = page.getByRole("link", {
      name: /See the RLS policy test|Read the visibility decision/,
    });
    await expect(proofLinks).toHaveCount(2);
    for (let index = 0; index < 2; index += 1) {
      await expectMinTouchTarget(proofLinks.nth(index));
    }
    const continueBox = await box(
      page
        .getByRole("button", { name: GUIDE.step3.continueLabel })
        .or(page.getByRole("link", { name: GUIDE.step3.continueLabel })),
    );
    expect(continueBox.width).toBeGreaterThanOrEqual(300);
    const factsBox = await box(
      page.getByText("Filtered by row-level security"),
    );
    expect(continueBox.y).toBeGreaterThan(factsBox.y + factsBox.height - 2);

    await setShowcaseViewport(page, "desktop");
    await clickGuideContinue(page, GUIDE.step3.continueLabel, STAFF_LANDING);
    await expectStep4Guide(page);
    await expectAxeAtBothWidths(page);

    // The confirmation dialog itself is a scanned surface at both widths.
    await setShowcaseViewport(page, "desktop");
    const dialog = await openResetDialog(page);
    await settle(page);
    await expectNoBlockingAxe(page);
    await expect(dialog).toBeVisible();
    await page.keyboard.press("Escape");
  });

  test("Arabic lobby smoke at 1440 and 390 renders RTL without overflow and axe-clean", async ({
    page,
    baseURL,
  }) => {
    await setLocale(
      page.context(),
      baseURL ?? SHOWCASE_BASE_URL,
      ARABIC_LOCALE,
    );
    for (const viewport of ["desktop", "phone"] as const) {
      const width = viewport === "desktop" ? 1440 : 390;
      await setShowcaseViewport(page, viewport);
      await page.goto(LOBBY_PATH);
      await expectDocumentDirection(page, "rtl");
      await expect(page.locator("html")).toHaveAttribute("lang", "ar");
      await expect(page.locator("h1").first()).toBeVisible();
      await expectNoHorizontalOverflow(page, width);
      await settle(page);
      await expectNoBlockingAxe(page);
    }
  });
});
