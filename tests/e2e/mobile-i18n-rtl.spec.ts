import { expectNoBlockingAxe } from "@/tests/support/axe";
import { box } from "@/tests/support/geometry";
import { waitForPageHydration } from "@/tests/support/hydration";
import { createTestTranslator } from "@/tests/support/i18n";
import { expect, test, type E2eUser, type Run } from "@/tests/support/run";
import {
  expectDocumentDirection,
  expectNoHorizontalOverflow,
  PSEUDO_RTL,
  setLocale,
} from "@/tests/support/rtl";

// Forced RTL renders pseudo-expanded English, so expected copy resolves
// through the same pseudo catalog the request config builds.
const pseudo = createTestTranslator("pseudo-rtl");

test.describe("Phase 1 forced RTL on a phone", () => {
  let run: Run;
  let owner: E2eUser;
  let customer: E2eUser;
  let orgSlug: string;

  test.beforeEach(async ({ run: fixture }) => {
    run = fixture;
    owner = await run.createUser("mobile-rtl-owner", "Rana Owner");
    customer = await run.createUser("mobile-rtl-customer", "Cara Customer");
    orgSlug = `e2e-${run.id}-mobile-rtl`;
    const organizationId = await run.seedOrganization({
      name: `E2E ${run.id} Mobile RTL`,
      slug: orgSlug,
      members: [
        { userId: owner.id, role: "owner" },
        { userId: customer.id, role: "customer" },
      ],
    });
    const ticketId = await run.seedTicket({
      organizationId,
      number: 1,
      customerUserId: customer.id,
      subject: "Printer cannot connect",
      status: "open",
    });
    await run.seedMessage({
      ticketId,
      authorUserId: customer.id,
      visibility: "public",
      body: "The printer is offline in the office.",
    });
  });

  test("the drawer opens inline-start and the notification sheet inline-end in RTL with no overflow", async ({
    page,
    request,
    baseURL,
  }) => {
    await run.signIn(request, page.context(), owner);
    await setLocale(page.context(), baseURL, PSEUDO_RTL);
    const width = page.viewportSize()?.width ?? 412;
    await page.goto(`/o/${orgSlug}/tickets`);
    await waitForPageHydration(page);

    await expectDocumentDirection(page, "rtl");
    await expectNoHorizontalOverflow(page, width);
    const headerBox = await box(page.locator("header"));
    expect(Math.round(headerBox.height)).toBe(56);

    const menu = page.getByRole("button", {
      name: pseudo("Common.header.openNavigation"),
    });
    await menu.tap();
    const drawer = page.getByRole("dialog", {
      name: pseudo("Common.header.navigation"),
    });
    await expect(drawer).toBeVisible();
    const drawerBox = await box(drawer);
    expect(Math.round(drawerBox.x + drawerBox.width)).toBeGreaterThanOrEqual(
      width - 2,
    );
    await page.keyboard.press("Escape");
    await expect(drawer).toBeHidden();
    await expect(menu).toBeFocused();

    const bell = page.getByRole("button", {
      name: pseudo("Notifications.bell.unread", { count: 0 }),
    });
    await bell.tap();
    const sheet = page.getByRole("dialog", {
      name: pseudo("Notifications.panel.title"),
    });
    await expect(sheet).toBeVisible();
    const sheetBox = await box(sheet);
    const closeBox = await box(
      sheet.getByRole("button", { name: pseudo("Notifications.panel.close") }),
    );
    // inline-end in RTL is the left edge of the header.
    expect(closeBox.x + closeBox.width / 2).toBeLessThan(
      sheetBox.x + sheetBox.width / 2,
    );
    await expectNoBlockingAxe(page);
    await page.keyboard.press("Escape");
    await expect(sheet).toBeHidden();
    await expect(bell).toBeFocused();
  });

  test("the composer tabs move with direction-aware arrows in RTL and stay axe clean", async ({
    page,
    request,
    baseURL,
  }) => {
    await run.signIn(request, page.context(), owner);
    await setLocale(page.context(), baseURL, PSEUDO_RTL);
    const width = page.viewportSize()?.width ?? 412;
    await page.goto(`/o/${orgSlug}/tickets/1`);
    await waitForPageHydration(page);

    await expectDocumentDirection(page, "rtl");
    await expectNoHorizontalOverflow(page, width);

    const tabs = page.getByRole("tablist", {
      name: pseudo("Conversations.composer.tablistLabel"),
    });
    const reply = tabs.getByRole("tab", {
      name: pseudo("Conversations.composer.tabs.public"),
      exact: true,
    });
    const internal = tabs.getByRole("tab", {
      name: pseudo("Conversations.composer.tabs.internal"),
    });
    await reply.focus();
    await page.keyboard.press("ArrowLeft");
    await expect(internal).toHaveAttribute("aria-selected", "true");
    await expect(internal).toBeFocused();
    await page.keyboard.press("ArrowRight");
    await expect(reply).toHaveAttribute("aria-selected", "true");
    await expect(reply).toBeFocused();

    await expectNoBlockingAxe(page);
  });
});
