import type { Locator } from "@playwright/test";
import { box } from "@/tests/support/geometry";
import { expectNoHorizontalOverflow } from "@/tests/support/rtl";
import {
  customerComposer,
  expect,
  openMissionTicket,
  setShowcaseViewport,
  staffComposer,
  startShowcase,
  switchPersona,
  test,
  UPLOADS_OFF_COPY,
} from "@/tests/support/showcase";

async function expectUploadsOff(composer: Locator) {
  await expect(composer).toBeVisible();
  await expect(
    composer.getByText(UPLOADS_OFF_COPY, { exact: true }),
  ).toBeVisible();
  await expect(composer.locator('input[type="file"]')).toHaveCount(0);
  await expect(composer.locator("[data-attachment-field]")).toHaveCount(0);
  await expect(
    composer.getByRole("button", { name: /attach|add attachment|upload/i }),
  ).toHaveCount(0);
  await expect(
    composer.getByRole("link", { name: /attach|add attachment|upload/i }),
  ).toHaveCount(0);
}

test.describe("showcase uploads off", () => {
  test("both composers show the helper and offer no attach control, with phone stacking", async ({
    page,
  }) => {
    test.setTimeout(180_000);
    await setShowcaseViewport(page, "desktop");
    await startShowcase(page);

    // Customer composer (Maya).
    const customer = customerComposer(page);
    await expectUploadsOff(customer);

    // Phone: the helper sits above a full-width Send reply.
    await setShowcaseViewport(page, "phone");
    const helper = customer.getByText(UPLOADS_OFF_COPY, { exact: true });
    const send = customer.getByRole("button", {
      name: "Send reply",
      exact: true,
    });
    const helperBox = await box(helper);
    const sendBox = await box(send);
    const composerBox = await box(customer);
    expect(sendBox.y).toBeGreaterThanOrEqual(
      helperBox.y + helperBox.height - 2,
    );
    expect(sendBox.width).toBeGreaterThanOrEqual(composerBox.width - 64);
    await expectNoHorizontalOverflow(page, 390);

    // Staff composer (Jordan): public reply and internal note tabs.
    await setShowcaseViewport(page, "desktop");
    await switchPersona(page, "agent");
    await openMissionTicket(page);
    const staff = staffComposer(page);
    await expectUploadsOff(staff);
    await page.getByRole("tab", { name: "Internal note" }).click();
    await expectUploadsOff(staff);
    await page.getByRole("tab", { name: "Reply", exact: true }).click();
    await expectUploadsOff(staff);
  });
});
