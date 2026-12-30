import {
  activeAssignment,
  addJordanInternalNote,
  assignJordanToSelf,
  clickGuideContinue,
  expect,
  expectStep1Done,
  expectStep2Done,
  expectStep3Reveal,
  GUIDE,
  sendJordanPublicReply,
  sendMayaReply,
  setShowcaseViewport,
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
  test("Maya sees the public reply while the internal note is absent from DOM, HTML, RSC payload and notification payloads", async ({
    page,
  }) => {
    test.setTimeout(180_000);
    await setShowcaseViewport(page, "desktop");
    await startShowcase(page);

    await sendMayaReply(page, MAYA_REPLY);
    await expectStep1Done(page);
    await clickGuideContinue(page, GUIDE.step1.continueLabel, "agent");

    await assignJordanToSelf(page);
    await sendJordanPublicReply(page, PUBLIC_REPLY);
    await addJordanInternalNote(page, INTERNAL_NOTE);
    await expectStep2Done(page);
    await clickGuideContinue(page, GUIDE.step2.continueLabel, "customer", {
      focusId: "tk-reveal-title",
    });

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

    // The raw server HTML and the RSC flight payload never carry the note.
    const missionPath = activeAssignment(page).missionPath;
    expect(new URL(page.url()).pathname).toBe(missionPath);
    const ticketUrl = `${SHOWCASE_BASE_URL}${missionPath}`;
    const htmlResponse = await page.context().request.get(ticketUrl, {
      headers: { Accept: "text/html" },
      failOnStatusCode: false,
    });
    expect(htmlResponse.status()).toBe(200);
    const rawHtml = await htmlResponse.text();
    expect(rawHtml).not.toContain("INTERNAL-ONLY-7Q2Z");
    expect(rawHtml).not.toContain("acquirer reference missing");

    const rscResponse = await page.context().request.get(ticketUrl, {
      headers: { RSC: "1", Accept: "text/x-component" },
      failOnStatusCode: false,
    });
    expect(rscResponse.status(), "RSC payload request succeeds").toBe(200);
    expect(
      rscResponse.headers()["content-type"] ?? "",
      "response is an RSC flight payload, not plain HTML",
    ).toContain("text/x-component");
    const rscPayload = await rscResponse.text();
    expect(rscPayload).not.toContain("INTERNAL-ONLY-7Q2Z");
    expect(rscPayload).not.toContain("acquirer reference missing");

    // Nor does any notification payload sent to Maya's session carry it.
    const notificationsResponse = await page
      .context()
      .request.get(
        `${SHOWCASE_BASE_URL}/demo/api/notifications?resource=list&limit=30`,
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
