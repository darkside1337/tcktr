import { randomUUID } from "node:crypto";
import type { Page } from "@playwright/test";
import { expectNoBlockingAxe } from "@/tests/support/axe";
import { box, settle } from "@/tests/support/geometry";
import { waitForPageHydration } from "@/tests/support/hydration";
import { createTestTranslator } from "@/tests/support/i18n";
import { expect, test, type E2eUser, type Run } from "@/tests/support/run";
import {
  expectDocumentDirection,
  expectNoHorizontalOverflow,
  ENGLISH,
  fontFaces,
  iconOrientation,
  isArabicFontFamily,
  isMirrored,
  isUnmirrored,
  PSEUDO_RTL,
  setLocale,
  trackFontRequests,
  usedFontFamilies,
} from "@/tests/support/rtl";

const WIDTHS = [390, 1440] as const;

// Forced RTL renders pseudo-expanded English, so expected copy resolves
// through the same pseudo catalog the request config builds.
const pseudo = createTestTranslator("pseudo-rtl");

type AuditSeed = {
  organizationId: string;
  actorUserId: string;
  eventType: string;
  entityType: "organization" | "ticket" | "membership" | "invitation";
  payload?: Record<string, unknown>;
};

async function seedAuditEvent(run: Run, seed: AuditSeed) {
  const id = randomUUID();
  await run.pg.query(
    `insert into public.audit_events
       (id, organization_id, actor_user_id, actor_type, entity_type, entity_id,
        event_type, payload, created_at)
     values ($1, $2, $3, 'user', $4, $5, $6, $7::jsonb, now())`,
    [
      id,
      seed.organizationId,
      seed.actorUserId,
      seed.entityType,
      randomUUID(),
      seed.eventType,
      JSON.stringify(seed.payload ?? {}),
    ],
  );
  run.track("audit_events", id);
}

const INTERACTIVE =
  "a[href], button, input, select, textarea, [tabindex]:not([tabindex='-1'])";

// Cheap keyboard smoke: Tab, Tab and Shift+Tab must each land on a real,
// visible interactive element rather than dropping focus to the body.
async function expectTabFocusLandsOnInteractive(page: Page) {
  const reachable = () =>
    page.evaluate((selector) => {
      const element = document.activeElement;
      if (!(element instanceof HTMLElement)) return false;
      const rect = element.getBoundingClientRect();
      return element.matches(selector) && rect.width > 0 && rect.height > 0;
    }, INTERACTIVE);

  for (const key of ["Tab", "Tab", "Shift+Tab"]) {
    await page.keyboard.press(key);
    await expect
      .poll(() =>
        page.evaluate(() => document.activeElement?.tagName ?? "BODY"),
      )
      .not.toBe("BODY");
    expect(await reachable(), `focus after ${key} is interactive`).toBe(true);
  }
}

test.describe("Phase 1 forced RTL", () => {
  let run: Run;
  let owner: E2eUser;
  let customer: E2eUser;
  let orgSlug: string;
  let organizationId: string;

  test.beforeEach(async ({ run: fixture }) => {
    run = fixture;
    owner = await run.createUser("rtl-owner", "Rana Owner");
    customer = await run.createUser("rtl-customer", "Cara Customer");
    orgSlug = `e2e-${run.id}-rtl`;
    organizationId = await run.seedOrganization({
      name: `E2E ${run.id} RTL`,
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

  test("English stays the LTR default and loads no Arabic font", async ({
    page,
    request,
  }) => {
    const fontRequests = trackFontRequests(page);

    await page.goto("/login");
    await expectDocumentDirection(page, "ltr");
    await expect(page.locator("html")).toHaveAttribute("lang", "en-GB");
    await expect(
      page.getByRole("heading", { level: 1, name: "Sign in" }),
    ).toBeVisible();

    // No Arabic face is loaded or applied, and no Arabic font file is fetched.
    const faces = await fontFaces(page);
    expect(
      faces.filter(
        (face) => isArabicFontFamily(face.family) && face.status !== "unloaded",
      ),
    ).toEqual([]);
    expect((await usedFontFamilies(page)).filter(isArabicFontFamily)).toEqual(
      [],
    );
    expect(fontRequests().filter(isArabicFontFamily)).toEqual([]);

    await run.signIn(request, page.context(), owner);
    await page.goto(`/o/${orgSlug}/tickets`);
    await expectDocumentDirection(page, "ltr");
    await expect(
      page.getByRole("heading", { level: 1, name: "Queue" }),
    ).toBeVisible();
  });

  test("login and the organisation picker keep pseudo-expanded copy in forced RTL without overflow", async ({
    page,
    request,
    baseURL,
  }) => {
    await setLocale(page.context(), baseURL, PSEUDO_RTL);

    for (const width of WIDTHS) {
      await page.setViewportSize({ width, height: 900 });
      await page.goto("/login");
      await expectDocumentDirection(page, "rtl");
      await expect(page.locator("html")).toHaveAttribute("lang", "en-GB");
      await expect(
        page.getByRole("heading", {
          level: 1,
          name: pseudo("Auth.login.title"),
        }),
      ).toBeVisible();
      await expectNoHorizontalOverflow(page, width);
    }
    await expectNoBlockingAxe(page);

    await run.signIn(request, page.context(), owner);
    await setLocale(page.context(), baseURL, PSEUDO_RTL);
    await run.seedOrganization({
      name: `E2E ${run.id} RTL Second`,
      slug: `e2e-${run.id}-rtl-second`,
      members: [{ userId: owner.id, role: "owner" }],
    });

    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto("/organisations");
    await expectDocumentDirection(page, "rtl");
    await expect(
      page.getByRole("heading", {
        level: 1,
        name: pseudo("Organizations.picker.title"),
      }),
    ).toBeVisible();
    await expectNoHorizontalOverflow(page, 1440);

    await page.setViewportSize({ width: 390, height: 844 });
    await expectNoHorizontalOverflow(page, 390);
  });

  test("the queue mirrors directional icons, keeps the wordmark LTR and does not overflow", async ({
    page,
    request,
    baseURL,
  }) => {
    await run.signIn(request, page.context(), owner);
    await setLocale(page.context(), baseURL, PSEUDO_RTL);
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto(`/o/${orgSlug}/tickets`);

    await expectDocumentDirection(page, "rtl");
    await expect(
      page.getByRole("heading", {
        level: 1,
        name: pseudo("Tickets.queue.title"),
      }),
    ).toBeVisible();
    await expectNoHorizontalOverflow(page, 1440);

    const pager = page.getByRole("navigation", {
      name: pseudo("Common.pagination.label"),
    });
    await expect(pager).toBeVisible();
    // Mirror list (Findings §4): pager chevrons flip with direction. The
    // implementation may use Tailwind v4's individual `rotate` property, so
    // the helper reads transform, rotate, scale and translate together.
    for (const icon of ["chevron-left", "chevron-right"]) {
      const glyph = pager.locator(`svg.lucide-${icon}`).first();
      await expect(glyph).toBeVisible();
      const orientation = await iconOrientation(glyph);
      expect(
        isMirrored(orientation),
        `${icon} mirrors in RTL (${JSON.stringify(orientation)})`,
      ).toBe(true);
    }

    // Do-not-mirror list: search, bell and menu keep their shape.
    for (const icon of ["search", "bell"]) {
      const glyph = page.locator(`svg.lucide-${icon}`).first();
      await expect(glyph).toBeVisible();
      const orientation = await iconOrientation(glyph);
      expect(
        isUnmirrored(orientation),
        `${icon} stays unmirrored (${JSON.stringify(orientation)})`,
      ).toBe(true);
    }

    // The wordmark is Latin art: the home link that carries it is an explicit
    // LTR wrapper, and the art itself is never mirrored.
    const homeLink = page
      .getByRole("link", { name: pseudo("Common.header.home") })
      .first();
    await expect(homeLink).toBeVisible();
    expect(
      await homeLink.evaluate(
        (element) => element.closest("[dir]")?.getAttribute("dir") ?? null,
      ),
    ).toBe("ltr");
    const wordmark = homeLink.locator("svg:visible").first();
    await expect(wordmark).toBeVisible();
    const wordmarkOrientation = await iconOrientation(wordmark);
    expect(
      isUnmirrored(wordmarkOrientation),
      `wordmark is not mirrored (${JSON.stringify(wordmarkOrientation)})`,
    ).toBe(true);

    await page.setViewportSize({ width: 390, height: 844 });
    await expectNoHorizontalOverflow(page, 390);
    await expectNoBlockingAxe(page);

    // Same page in English: the mirror icons have no transform at all.
    await setLocale(page.context(), baseURL, ENGLISH);
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto(`/o/${orgSlug}/tickets`);
    await expectDocumentDirection(page, "ltr");
    for (const icon of ["chevron-left", "chevron-right"]) {
      const orientation = await iconOrientation(
        page
          .getByRole("navigation", { name: "Pagination" })
          .locator(`svg.lucide-${icon}`)
          .first(),
      );
      expect(
        isUnmirrored(orientation),
        `${icon} unmirrored in LTR (${JSON.stringify(orientation)})`,
      ).toBe(true);
    }
  });

  test("the ticket detail and composer keep RTL layout and move tabs with direction-aware arrows", async ({
    page,
    request,
    baseURL,
  }) => {
    await run.signIn(request, page.context(), owner);
    await setLocale(page.context(), baseURL, PSEUDO_RTL);
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto(`/o/${orgSlug}/tickets/1`);
    await waitForPageHydration(page);

    await expectDocumentDirection(page, "rtl");
    await expect(
      page.getByRole("heading", { level: 1, name: "Printer cannot connect" }),
    ).toBeVisible();
    await expectNoHorizontalOverflow(page, 1440);

    // The head's back arrow belongs to the mirror list.
    const back = page
      .getByRole("main")
      .getByRole("link", {
        name: pseudo("Common.nav.queue"),
        exact: true,
      })
      .locator("svg");
    await expect(back).toBeVisible();
    const backOrientation = await iconOrientation(back);
    expect(
      isMirrored(backOrientation),
      `back arrow mirrors in RTL (${JSON.stringify(backOrientation)})`,
    ).toBe(true);

    // In RTL the visual left arrow is "next": ArrowLeft moves Reply ->
    // Internal note, ArrowRight moves back.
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

    await page.setViewportSize({ width: 390, height: 844 });
    await expectNoHorizontalOverflow(page, 390);
  });

  test("the ticket detail stays English/LTR with an unmirrored back arrow", async ({
    page,
    request,
  }) => {
    await run.signIn(request, page.context(), owner);
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto(`/o/${orgSlug}/tickets/1`);
    await waitForPageHydration(page);

    // No locale cookie: the same seeded ticket renders in the English default.
    await expectDocumentDirection(page, "ltr");
    await expect(page.locator("html")).toHaveAttribute("lang", "en-GB");
    await expect(
      page.getByRole("heading", { level: 1, name: "Printer cannot connect" }),
    ).toBeVisible();

    const back = page
      .getByRole("main")
      .getByRole("link", { name: "Queue", exact: true })
      .locator("svg");
    await expect(back).toBeVisible();
    const orientation = await iconOrientation(back);
    expect(
      isUnmirrored(orientation),
      `back arrow unmirrored in LTR (${JSON.stringify(orientation)})`,
    ).toBe(true);
  });

  test("members, invitations and audit tables render in RTL without overflow", async ({
    page,
    request,
    baseURL,
  }) => {
    await run.seedInvitation({
      organizationId,
      email: `e2e-invitee-${run.id}@example.test`,
      role: "agent",
      invitedBy: owner.id,
    });
    await seedAuditEvent(run, {
      organizationId,
      actorUserId: owner.id,
      eventType: "invitation.created",
      entityType: "invitation",
      payload: { email: `e2e-invitee-${run.id}@example.test`, role: "agent" },
    });

    await run.signIn(request, page.context(), owner);
    await setLocale(page.context(), baseURL, PSEUDO_RTL);
    await page.setViewportSize({ width: 1440, height: 900 });

    for (const [path, heading] of [
      ["members", pseudo("Members.title")],
      ["invitations", pseudo("Invitations.title")],
      ["audit", pseudo("Audit.title")],
    ] as const) {
      await page.goto(`/o/${orgSlug}/${path}`);
      await expectDocumentDirection(page, "rtl");
      await expect(
        page.getByRole("heading", { level: 1, name: heading }),
      ).toBeVisible();
      await expectNoHorizontalOverflow(page, 1440);
      await expectNoBlockingAxe(page);
      await expectTabFocusLandsOnInteractive(page);
    }

    // The phone layout stacks these records into cards; it must stay inside
    // the 390 frame just like the desktop table.
    await page.setViewportSize({ width: 390, height: 844 });
    for (const path of ["members", "invitations", "audit"] as const) {
      await page.goto(`/o/${orgSlug}/${path}`);
      await expectDocumentDirection(page, "rtl");
      await expectNoHorizontalOverflow(page, 390);
    }
  });

  test("the phone navigation drawer opens inline-start and the notification sheet inline-end in RTL", async ({
    page,
    request,
    baseURL,
  }) => {
    await run.signIn(request, page.context(), owner);
    await setLocale(page.context(), baseURL, PSEUDO_RTL);
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(`/o/${orgSlug}/tickets`);
    await waitForPageHydration(page);
    await expectDocumentDirection(page, "rtl");

    const menu = page.getByRole("button", {
      name: pseudo("Common.header.openNavigation"),
    });
    await menu.click();
    const drawer = page.getByRole("dialog", {
      name: pseudo("Common.header.navigation"),
    });
    await expect(drawer).toBeVisible();
    const drawerBox = await box(drawer);
    // inline-start in RTL is the right edge.
    expect(Math.round(drawerBox.x + drawerBox.width)).toBeGreaterThanOrEqual(
      388,
    );
    await page.keyboard.press("Escape");
    await expect(drawer).toBeHidden();
    await expect(menu).toBeFocused();

    const bell = page.getByRole("button", {
      name: pseudo("Notifications.bell.unread", { count: 0 }),
    });
    await bell.click();
    const sheet = page.getByRole("dialog", {
      name: pseudo("Notifications.panel.title"),
    });
    await expect(sheet).toBeVisible();
    const sheetBox = await box(sheet);
    const closeBox = await box(
      sheet.getByRole("button", { name: pseudo("Notifications.panel.close") }),
    );
    // The close control sits at the inline end: the left half in RTL.
    expect(closeBox.x + closeBox.width / 2).toBeLessThan(
      sheetBox.x + sheetBox.width / 2,
    );
    await expectNoBlockingAxe(page);
    await page.keyboard.press("Escape");
    await expect(sheet).toBeHidden();
    await expect(bell).toBeFocused();
  });
});

test.describe("Phase 1 design-system island and Arabic specimen", () => {
  test("the design system is an English/LTR island with an Arabic RTL specimen", async ({
    page,
    baseURL,
  }) => {
    await setLocale(page.context(), baseURL, PSEUDO_RTL);
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto("/design-system");

    // The document follows the request locale; the island opts out.
    await expectDocumentDirection(page, "rtl");
    const island = page.locator('[data-design-system-island="en"]');
    await expect(island).toHaveAttribute("dir", "ltr");
    await expect(island).toHaveAttribute("lang", "en");

    const specimen = page.locator('[data-specimen="arabic-typography"]');
    await expect(specimen).toHaveAttribute("lang", "ar");
    await expect(specimen).toHaveAttribute("dir", "rtl");
    expect(
      await specimen.evaluate(
        (element) =>
          element.closest('[data-design-system-island="en"]') !== null,
      ),
    ).toBe(true);
  });

  test("the Arabic specimen has no clipped text and keeps its fixed rows at 390 and 1440", async ({
    page,
    baseURL,
  }) => {
    await setLocale(page.context(), baseURL, PSEUDO_RTL);

    for (const width of WIDTHS) {
      await page.setViewportSize({ width, height: 900 });
      await page.goto("/design-system");
      const specimen = page.locator('[data-specimen="arabic-typography"]');
      await specimen.scrollIntoViewIfNeeded();
      await settle(page);

      const container = await specimen.evaluate((element) => {
        const rect = element.getBoundingClientRect();
        return {
          left: rect.left,
          right: rect.right,
          scrollWidth: element.scrollWidth,
          clientWidth: element.clientWidth,
        };
      });
      expect(container.left).toBeGreaterThanOrEqual(-1);
      expect(container.right).toBeLessThanOrEqual(width + 1);
      expect(container.scrollWidth).toBeLessThanOrEqual(
        container.clientWidth + 1,
      );

      const roles = specimen.locator("[data-type-role]");
      await expect.poll(() => roles.count()).toBeGreaterThanOrEqual(5);
      const problems = await roles.evaluateAll((elements) =>
        elements.flatMap((element) => {
          const role = element.getAttribute("data-type-role") ?? "?";
          const rect = element.getBoundingClientRect();
          const style = getComputedStyle(element);
          const issues: string[] = [];
          if (!element.textContent?.trim()) issues.push(`${role}: empty text`);
          if (rect.width <= 0 || rect.height <= 0) {
            issues.push(`${role}: zero-size box`);
          }
          if (rect.left < -1 || rect.right > window.innerWidth + 1) {
            issues.push(
              `${role}: outside viewport (${rect.left}-${rect.right})`,
            );
          }
          if (
            element.clientWidth > 0 &&
            element.scrollWidth > element.clientWidth + 1
          ) {
            issues.push(
              `${role}: horizontal overflow ${element.scrollWidth}>${element.clientWidth}`,
            );
          }
          if (
            element.clientHeight > 0 &&
            (style.overflowY === "hidden" || style.overflowY === "clip") &&
            element.scrollHeight > element.clientHeight + 1
          ) {
            issues.push(
              `${role}: vertical clip ${element.scrollHeight}>${element.clientHeight}`,
            );
          }
          return issues;
        }),
      );
      expect(problems).toEqual([]);

      const text = await specimen.innerText();
      expect(text).toContain("TCK-123");
      expect(text).toMatch(/[\w.+-]+@[\w-]+\.[\w.-]+/);
      expect(text).toMatch(/[A-Za-z]{3,}/);
      expect(text).toMatch(/\d/);

      for (const [row, height] of [
        ["queue", 56],
        ["nav", 36],
        ["admin", 64],
      ] as const) {
        const sample = specimen.locator(
          `[data-specimen-row="${row}"][data-row-height="${height}"]`,
        );
        await expect(sample).toHaveCount(1);
        const sampleBox = await box(sample);
        expect(Math.round(sampleBox.height), `${row} row height`).toBe(height);
      }
    }
  });
});
