import AxeBuilder from "@axe-core/playwright";
import type { Locator, Page } from "@playwright/test";
import { expectNoBlockingAxe } from "@/tests/support/axe";
import { box, settle } from "@/tests/support/geometry";
import { ARABIC_LOCALE, createTestTranslator } from "@/tests/support/i18n";
import {
  expectDocumentDirection,
  expectNoHorizontalOverflow,
  iconOrientation,
  isMirrored,
  setLocale,
} from "@/tests/support/rtl";
import {
  actionLocator,
  activeAssignment,
  addJordanInternalNote,
  assignJordanToSelf,
  clickGuideContinue,
  expect,
  expectGuideHeadingOrder,
  expectMinTouchTarget,
  expectMissionSwitchForm,
  expectPreGuide,
  expectStep1Done,
  expectStep2Checklist,
  expectStep2Done,
  expectStep2NotePending,
  expectStep2Pending,
  expectStep3Reveal,
  expectStep4Guide,
  GUIDE,
  LOBBY,
  LOBBY_PATH,
  MISSION_SUBJECT,
  openResetDialog,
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
  "FINANCE-INTERNAL-7Q2Z: acquirer reference missing; do not promise a date.";

const PINNED_PROOF_TEST_HREF =
  "https://github.com/darkside1337/tcktr/blob/eacc10c/features/conversations/tests/queries.integration.test.ts";
const PINNED_PROOF_ADR_HREF =
  "https://github.com/darkside1337/tcktr/blob/eacc10c/docs/adr/0006-derived-record-visibility.md";

const en = createTestTranslator("en-GB");
const ar = createTestTranslator("ar-u-ca-gregory-nu-latn");
type Locale = "en" | "ar";
const TRANSLATORS: Record<Locale, typeof en> = { en, ar };
type TourState = "pre" | "step1" | "step2Pending" | "step3" | "step4Ready";

function tr(t: typeof en, key: string): string {
  return (t as unknown as (messageKey: string) => string)(key);
}

function normalizedText(value: string): string {
  return value.replace(/\s+/g, " ").trim();
}

function guidePanels(page: Page): Locator {
  return page.locator(
    'section[aria-labelledby="tk-tour-title"], section[aria-labelledby="tk-reveal-title"]',
  );
}

function guidePanel(page: Page): Locator {
  return guidePanels(page).first();
}

function barRegion(page: Page, t: typeof en): Locator {
  return page.getByRole("region", {
    name: tr(t, "Demo.bar.liveSandbox"),
  });
}

function stateTitleKey(state: TourState): string {
  switch (state) {
    case "pre":
      return "Demo.tour.steps.pre.title";
    case "step1":
      return "Demo.tour.steps.replyDone.title";
    case "step2Pending":
      return "Demo.tour.steps.support.title";
    case "step3":
      return "Demo.reveal.title";
    case "step4Ready":
      return "Demo.tour.steps.owner.title";
  }
}

function stateH1Name(state: TourState, t: typeof en): string {
  return state === "step4Ready" ? tr(t, "Dashboard.title") : MISSION_SUBJECT;
}

async function expectEnLocale(page: Page): Promise<void> {
  await expectDocumentDirection(page, "ltr");
  await expect(page.locator("html")).not.toHaveAttribute("lang", "ar");
}

async function expectArLocale(page: Page): Promise<void> {
  await expectDocumentDirection(page, "rtl");
  await expect(page.locator("html")).toHaveAttribute("lang", "ar");
}

async function expectPoliteStatus(
  panel: Locator,
  expectedTitle: string,
): Promise<void> {
  const status = panel.locator('[role="status"][aria-live="polite"]');
  await expect(status).toHaveCount(1);
  await expect(status).toHaveAttribute("aria-atomic", "true");
  await expect(status).toContainText(expectedTitle);
}

async function expectStateCopy(
  page: Page,
  state: TourState,
  locale: Locale,
): Promise<void> {
  const t = TRANSLATORS[locale];
  await expect(guidePanels(page)).toHaveCount(1);
  const panel = guidePanel(page);
  await expect(panel).toBeVisible();
  const title = tr(t, stateTitleKey(state));
  await expectPoliteStatus(panel, title);
  if (state !== "step4Ready") {
    const skipLabel = tr(t, "Demo.tour.skip");
    const skip = actionLocator(page, skipLabel);
    await expect(skip).toBeVisible();
    await expect(skip).toBeEnabled();
  }

  if (state === "pre") {
    await expect(
      panel.getByText(tr(t, "Demo.tour.steps.pre.label"), { exact: true }),
    ).toBeVisible();
    await expect(
      panel.getByRole("heading", { level: 2, name: title }),
    ).toBeVisible();
    await expect(
      panel.getByText(tr(t, "Demo.tour.steps.pre.body"), { exact: true }),
    ).toBeVisible();
    const replyLink = panel.getByRole("link", {
      name: tr(t, "Demo.tour.steps.pre.replyAnchor"),
      exact: true,
    });
    await expect(replyLink).toBeVisible();
    await expect(replyLink).toHaveAttribute("href", "#tour-reply");
    await expect(page.locator("#tour-reply")).toHaveCount(1);
    for (const key of [
      "Demo.tour.continueAsJordan",
      "Demo.tour.continueAsMaya",
      "Demo.tour.continueAsPriya",
    ] as const) {
      await expect(actionLocator(page, tr(t, key))).toHaveCount(0);
    }
    return;
  }

  if (state === "step1") {
    await expect(
      panel.getByText(tr(t, "Demo.tour.steps.replyDone.label"), {
        exact: true,
      }),
    ).toBeVisible();
    await expect(
      panel.getByRole("heading", { level: 2, name: title }),
    ).toBeVisible();
    await expect(
      panel.getByText(tr(t, "Demo.tour.steps.replyDone.body"), {
        exact: true,
      }),
    ).toBeVisible();
    const continueButton = await expectMissionSwitchForm(
      page,
      tr(t, "Demo.tour.continueAsJordan"),
      "agent",
    );
    await expect(continueButton).toBeEnabled();
    return;
  }

  if (state === "step2Pending") {
    await expect(
      panel.getByText(tr(t, "Demo.tour.steps.support.label"), {
        exact: true,
      }),
    ).toBeVisible();
    await expect(
      panel.getByRole("heading", { level: 2, name: title }),
    ).toBeVisible();
    await expect(
      panel.getByText(tr(t, "Demo.tour.steps.support.body"), {
        exact: true,
      }),
    ).toBeVisible();
    const pending = tr(t, "Demo.tour.status.pending");
    const done = tr(t, "Demo.tour.status.done");
    await expect(panel.getByText(done, { exact: true })).toHaveCount(0);
    for (const key of [
      "Demo.tour.steps.support.checklist.assigned",
      "Demo.tour.steps.support.checklist.replied",
      "Demo.tour.steps.support.checklist.noted",
    ] as const) {
      const label = tr(t, key);
      const item = panel.locator("li", { hasText: label }).first();
      await expect(item).toBeVisible();
      await expect(item).toContainText(`${label} · ${pending}`);
      await expect(item).toHaveAttribute("aria-label", `${label}: ${pending}`);
      await expect(item.locator("svg")).toHaveCount(1);
    }
    const continueButton = await expectMissionSwitchForm(
      page,
      tr(t, "Demo.tour.continueAsMaya"),
      "customer",
    );
    await expect(continueButton).toBeDisabled();
    return;
  }

  if (state === "step3") {
    await expect(
      panel.getByText(tr(t, "Demo.reveal.kicker"), { exact: true }),
    ).toBeVisible();
    await expect(
      panel.getByRole("heading", { level: 2, name: title }),
    ).toBeVisible();
    await expect(
      panel.getByText(tr(t, "Demo.reveal.body"), { exact: true }),
    ).toBeVisible();
    const facts = [
      ["Demo.reveal.facts.visible.label", "Demo.reveal.facts.visible.value"],
      ["Demo.reveal.facts.filtered.label", "Demo.reveal.facts.filtered.value"],
      [
        "Demo.reveal.facts.notSelected.label",
        "Demo.reveal.facts.notSelected.value",
      ],
    ] as const;
    for (const [labelKey, valueKey] of facts) {
      await expect(
        panel.getByText(tr(t, labelKey), { exact: true }),
      ).toBeVisible();
      await expect(
        panel.getByText(tr(t, valueKey), { exact: true }),
      ).toBeVisible();
    }
    const links = [
      [tr(t, "Demo.reveal.links.test"), PINNED_PROOF_TEST_HREF],
      [tr(t, "Demo.reveal.links.adr"), PINNED_PROOF_ADR_HREF],
    ] as const;
    for (const [label, href] of links) {
      const link = panel.getByRole("link", { name: label, exact: true });
      await expect(link).toBeVisible();
      await expect(link).toHaveAttribute("href", href);
      expect(href).toContain("blob/eacc10c/");
      expect(href).not.toContain("/blob/main/");
    }
    await expect(panel.getByText(INTERNAL_NOTE)).toHaveCount(0);
    const continueButton = await expectMissionSwitchForm(
      page,
      tr(t, "Demo.tour.continueAsPriya"),
      "owner",
    );
    await expect(continueButton).toBeVisible();
    await expect(continueButton).toBeEnabled();
    return;
  }

  await expect(
    panel.getByText(tr(t, "Demo.tour.steps.owner.label"), { exact: true }),
  ).toBeVisible();
  await expect(
    panel.getByRole("heading", { level: 2, name: title }),
  ).toBeVisible();
  await expect(
    panel.getByText(tr(t, "Demo.tour.steps.owner.body"), { exact: true }),
  ).toBeVisible();
  for (const key of ["history", "conversation", "note"] as const) {
    const source = tr(t, `Demo.tour.steps.owner.evidence.${key}.source`);
    const detail = tr(t, `Demo.tour.steps.owner.evidence.${key}.detail`);
    const when = tr(t, `Demo.tour.steps.owner.evidence.${key}.when`);
    const row = panel
      .locator("li")
      .filter({ hasText: source })
      .filter({ hasText: detail });
    await expect(row).toHaveCount(1);
    await expect(row).toContainText(when);
  }
  await expect(
    panel.getByText(tr(t, "Demo.tour.steps.owner.nextTitle")),
  ).toHaveCount(0);
  const openHistory = actionLocator(page, tr(t, "Demo.tour.openHistory"));
  await expect(openHistory).toBeVisible();
  await expect(openHistory).toHaveAttribute(
    "href",
    activeAssignment(page).missionPath,
  );
  const explore = actionLocator(page, tr(t, "Demo.tour.exploreFreely"));
  await expect(explore).toBeVisible();
  await expect(explore).toBeEnabled();
}

async function expectGuideBelowH1(page: Page, h1Name: string): Promise<void> {
  const h1 = page.getByRole("heading", { level: 1, name: h1Name }).first();
  await expect(h1).toBeVisible();
  const panel = guidePanel(page);
  await expect(panel).toBeVisible();
  const h1Box = await box(h1);
  const panelBox = await box(panel);
  expect(
    panelBox.y,
    "the guide renders after the page h1 in visual order",
  ).toBeGreaterThanOrEqual(h1Box.y + h1Box.height - 2);
}

async function expectTouchTargets(
  scope: Locator,
  label: string,
  selector = "button, a",
  minimum = 44,
): Promise<void> {
  const controls = scope.locator(selector);
  const count = await controls.count();
  let visible = 0;
  for (let index = 0; index < count; index += 1) {
    const control = controls.nth(index);
    if (!(await control.isVisible())) continue;
    visible += 1;
    const measured = await control.evaluate((element) => {
      const rect = element.getBoundingClientRect();
      return {
        width: rect.width,
        height: rect.height,
        name:
          element.getAttribute("aria-label") ??
          element.textContent?.trim() ??
          element.tagName,
      };
    });
    expect(
      measured.height,
      `${label} target height (${measured.name.slice(0, 32)})`,
    ).toBeGreaterThanOrEqual(minimum);
    expect(
      measured.width,
      `${label} target width (${measured.name.slice(0, 32)})`,
    ).toBeGreaterThanOrEqual(minimum);
  }
  expect(visible, `${label} has visible targets`).toBeGreaterThan(0);
}

async function expectNoClippedGuide(page: Page, width: number): Promise<void> {
  await settle(page);
  const panel = guidePanel(page);
  await expect(panel).toBeVisible();
  const report = await panel.evaluate((root) => {
    const rect = root.getBoundingClientRect();
    const style = getComputedStyle(root);
    const offenders: string[] = [];
    const nodes = Array.from(root.querySelectorAll("button, a, h2, p, li"));
    for (const node of nodes) {
      const nodeStyle = getComputedStyle(node);
      const nodeBox = node.getBoundingClientRect();
      if (
        nodeStyle.display === "none" ||
        nodeStyle.visibility === "hidden" ||
        nodeBox.width <= 0 ||
        nodeBox.height <= 0
      ) {
        continue;
      }
      if (nodeBox.left < -1 || nodeBox.right > window.innerWidth + 1) {
        offenders.push(
          `${node.tagName} ${JSON.stringify((node.textContent ?? "").trim().slice(0, 40))} [${Math.round(nodeBox.left)},${Math.round(nodeBox.right)}]`,
        );
      }
    }
    return {
      left: rect.left,
      right: rect.right,
      scrollWidth: root.scrollWidth,
      clientWidth: root.clientWidth,
      innerWidth: window.innerWidth,
      offenders,
      clipsVertically:
        (style.overflowY === "hidden" || style.overflowY === "clip") &&
        root.scrollHeight > root.clientHeight + 1,
    };
  });
  expect(
    report.left,
    "guide stays inside the left edge",
  ).toBeGreaterThanOrEqual(-1);
  expect(
    report.right,
    `guide stays inside the right edge (${width}px)`,
  ).toBeLessThanOrEqual(width + 1);
  expect(report.innerWidth).toBe(width);
  expect(
    report.scrollWidth,
    `guide content does not overflow horizontally (${width}px)`,
  ).toBeLessThanOrEqual(report.clientWidth + 1);
  expect(report.offenders, `no clipped guide content at ${width}px`).toEqual(
    [],
  );
  expect(report.clipsVertically).toBe(false);
}

async function expectMirroredProofArrows(page: Page): Promise<void> {
  const t = TRANSLATORS.ar;
  for (const key of [
    "Demo.reveal.links.test",
    "Demo.reveal.links.adr",
  ] as const) {
    const link = page.getByRole("link", {
      name: tr(t, key),
      exact: true,
    });
    await expect(link).toBeVisible();
    const arrow = link.locator("svg");
    await expect(arrow).toHaveCount(1);
    const orientation = await iconOrientation(arrow);
    expect(
      isMirrored(orientation),
      `Arabic proof link arrow is mirrored (${key})`,
    ).toBe(true);
  }
}

async function collectGuideBidiViolations(page: Page): Promise<string[]> {
  return guidePanel(page).evaluate((root) => {
    const violations = new Set<string>();
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      const text = node.textContent ?? "";
      if (!text.includes("TCK-1046")) continue;
      const parent = node.parentElement;
      if (!parent) continue;
      if (parent.closest('bdi[dir="ltr"], [dir="ltr"]')) continue;
      if (/[\u2066\u2067\u2068\u2069]/.test(text)) continue;
      violations.add(`${parent.tagName}: ${text.trim().slice(0, 80)}`);
    }
    return [...violations];
  });
}

async function collectBlockingAxeText(
  page: Page,
  context: string,
): Promise<string[]> {
  await expect(page).toHaveTitle(/\S/);
  const results = await new AxeBuilder({ page }).analyze();
  return results.violations
    .filter(
      (violation) =>
        violation.impact === "serious" || violation.impact === "critical",
    )
    .flatMap((violation) =>
      violation.nodes.map(
        (node) =>
          `${context} ${violation.id}: ${node.html.slice(0, 180)} (${(node.failureSummary ?? "").slice(0, 140)})`,
      ),
    );
}

async function expectStateMatrix(
  page: Page,
  state: TourState,
  locale: Locale,
  bidiViolations: Set<string>,
  axeViolations: string[],
): Promise<void> {
  const t = TRANSLATORS[locale];
  if (locale === "ar") {
    await expectArLocale(page);
  } else {
    await expectEnLocale(page);
  }
  await expectStateCopy(page, state, locale);
  const h1Name = stateH1Name(state, t);
  const h2Name = tr(t, stateTitleKey(state));
  await expectGuideHeadingOrder(page, h1Name, h2Name);

  for (const { width, height } of [
    { width: 1440, height: 900 },
    { width: 390, height: 844 },
  ]) {
    await page.setViewportSize({ width, height });
    await settle(page);
    await expectGuideBelowH1(page, h1Name);
    await expectNoHorizontalOverflow(page, width);
    axeViolations.push(
      ...(await collectBlockingAxeText(page, `${locale} ${state} ${width}px`)),
    );
    if (locale === "ar") {
      await expectArLocale(page);
      if (state === "step3") {
        await expectMirroredProofArrows(page);
      }
      for (const violation of await collectGuideBidiViolations(page)) {
        bidiViolations.add(violation);
      }
    }
    if (width === 390) {
      await expectTouchTargets(
        guidePanel(page),
        `${locale} ${state} 390px guide controls`,
      );
      await expectTouchTargets(
        barRegion(page, t),
        `${locale} ${state} 390px DemoBar controls`,
      );
    } else {
      await expectTouchTargets(
        guidePanel(page),
        `${locale} ${state} 1440px guide buttons`,
        "button",
      );
    }
  }

  for (const width of [768, 320]) {
    await page.setViewportSize({ width, height: 900 });
    await settle(page);
    await expectGuideBelowH1(page, h1Name);
    await expectNoHorizontalOverflow(page, width);
    await expectNoClippedGuide(page, width);
    await expectTouchTargets(
      guidePanel(page),
      `${locale} ${state} ${width}px guide controls`,
    );
    await expectTouchTargets(
      barRegion(page, t),
      `${locale} ${state} ${width}px DemoBar controls`,
    );
    if (locale === "ar") {
      if (state === "step3") {
        await expectMirroredProofArrows(page);
      }
      for (const violation of await collectGuideBidiViolations(page)) {
        bidiViolations.add(violation);
      }
    }
  }
  await setShowcaseViewport(page, "desktop");
}

async function switchPageLocale(
  page: Page,
  base: string,
  locale: Locale,
): Promise<void> {
  await setLocale(page.context(), base, locale);
  await page.reload();
  if (locale === "ar") {
    await expectArLocale(page);
  } else {
    await expectEnLocale(page);
  }
}

test.describe("showcase accessibility", () => {
  test("lobby is axe-clean at 1440x900 and 390x844", async ({ page }) => {
    for (const viewport of ["desktop", "phone"] as const) {
      await setShowcaseViewport(page, viewport);
      await page.goto(LOBBY_PATH);
      await expect(
        page.getByRole("heading", { level: 1, name: LOBBY.title }),
      ).toBeVisible();
      const outline = page.getByRole("list", { name: LOBBY.outlineLabel });
      await expect(outline).toBeVisible();
      await expect(outline.locator(":scope > li")).toHaveCount(4);
      await settle(page);
      await expectNoBlockingAxe(page);
      if (viewport === "phone") {
        await expectNoHorizontalOverflow(page, 390);
      }
    }
  });

  test("English and Arabic tour states meet the axe, touch-target, RTL, bidi and 320/768 layout matrix", async ({
    page,
    baseURL,
  }) => {
    test.setTimeout(480_000);
    const base = baseURL ?? SHOWCASE_BASE_URL;
    const bidiViolations = new Set<string>();
    const axeViolations: string[] = [];

    await setShowcaseViewport(page, "desktop");
    await startShowcase(page);
    await expectPreGuide(page);
    await expectStateMatrix(page, "pre", "en", bidiViolations, axeViolations);
    await switchPageLocale(page, base, "ar");
    await expectStateMatrix(page, "pre", "ar", bidiViolations, axeViolations);
    await switchPageLocale(page, base, "en");

    await sendMayaReply(page, MAYA_REPLY);
    await expectStep1Done(page);
    await expectStateMatrix(page, "step1", "en", bidiViolations, axeViolations);
    await switchPageLocale(page, base, "ar");
    await expectStateMatrix(page, "step1", "ar", bidiViolations, axeViolations);
    await switchPageLocale(page, base, "en");

    await clickGuideContinue(page, GUIDE.step1.continueLabel, "agent", {
      focusId: "tk-tour-title",
    });
    await expectStep2Pending(page);
    await expectStateMatrix(
      page,
      "step2Pending",
      "en",
      bidiViolations,
      axeViolations,
    );
    await switchPageLocale(page, base, "ar");
    await expectStateMatrix(
      page,
      "step2Pending",
      "ar",
      bidiViolations,
      axeViolations,
    );
    await switchPageLocale(page, base, "en");
    await expectStep2Pending(page);

    await assignJordanToSelf(page);
    await expectStep2Checklist(page, {
      assigned: true,
      replied: "pending",
      noted: false,
      continueEnabled: false,
    });
    await sendJordanPublicReply(page, PUBLIC_REPLY);
    await expectStep2NotePending(page);
    await addJordanInternalNote(page, INTERNAL_NOTE);
    await expectStep2Done(page);

    await clickGuideContinue(page, GUIDE.step2.continueLabel, "customer", {
      focusId: "tk-reveal-title",
    });
    await expectStep3Reveal(page);
    await expectStateMatrix(page, "step3", "en", bidiViolations, axeViolations);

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

    await switchPageLocale(page, base, "ar");
    await expectStateMatrix(page, "step3", "ar", bidiViolations, axeViolations);
    await switchPageLocale(page, base, "en");

    await clickGuideContinue(page, GUIDE.step3.continueLabel, "owner", {
      focusId: "tk-tour-title",
    });
    await expectStep4Guide(page);
    await expectStateMatrix(
      page,
      "step4Ready",
      "en",
      bidiViolations,
      axeViolations,
    );
    await switchPageLocale(page, base, "ar");
    await expectStateMatrix(
      page,
      "step4Ready",
      "ar",
      bidiViolations,
      axeViolations,
    );
    await switchPageLocale(page, base, "en");

    // The confirmation dialog itself is a scanned surface at both widths.
    await setShowcaseViewport(page, "desktop");
    const dialog = await openResetDialog(page);
    await settle(page);
    await expectNoBlockingAxe(page);
    await expect(dialog).toBeVisible();
    await page.keyboard.press("Escape");

    expect(
      [...new Set(axeViolations)],
      "blocking axe violations across the tour matrix",
    ).toEqual([]);
    expect(
      [...bidiViolations],
      "Arabic guide copy isolates TCK-1046 with bdi/dir or Unicode isolates",
    ).toEqual([]);
  });

  test("Arabic lobby smoke at 1440 and 390 renders RTL, four stops, mirrored arrow, isolated brand and axe-clean", async ({
    page,
    baseURL,
  }) => {
    const base = baseURL ?? SHOWCASE_BASE_URL;
    await setLocale(page.context(), base, ARABIC_LOCALE);
    for (const viewport of ["desktop", "phone"] as const) {
      const width = viewport === "desktop" ? 1440 : 390;
      await setShowcaseViewport(page, viewport);
      await page.goto(LOBBY_PATH);
      await expectDocumentDirection(page, "rtl");
      await expect(page.locator("html")).toHaveAttribute("lang", "ar");
      await expect(
        page.getByRole("heading", {
          level: 1,
          name: ar("Demo.lobby.title"),
        }),
      ).toBeVisible();
      const outline = page.getByRole("list", {
        name: tr(ar, "Demo.lobby.outlineLabel"),
      });
      await expect(outline).toBeVisible();
      await expect(outline.locator(":scope > li")).toHaveCount(4);
      const stops = [
        [
          "Demo.lobby.outline.stop1.lead",
          "Demo.lobby.outline.stop1.strong",
          "Demo.lobby.outline.stop1.tail",
        ],
        [
          "Demo.lobby.outline.stop2.lead",
          "Demo.lobby.outline.stop2.strong",
          "Demo.lobby.outline.stop2.tail",
        ],
        [
          "Demo.lobby.outline.stop3.lead",
          "Demo.lobby.outline.stop3.strong",
          "Demo.lobby.outline.stop3.tail",
        ],
        [
          "Demo.lobby.outline.stop4.lead",
          "Demo.lobby.outline.stop4.strong",
          "Demo.lobby.outline.stop4.tail",
        ],
      ] as const;
      for (const [index, keys] of stops.entries()) {
        const expected = normalizedText(
          keys.map((key) => tr(ar, key)).join(""),
        );
        expect(
          normalizedText(
            await outline.locator(":scope > li").nth(index).innerText(),
          ),
        ).toContain(expected);
      }
      const signIn = page.locator('header a[href="/login"]');
      await expect(signIn).toBeVisible();
      await expect(signIn.locator('bdi[dir="ltr"]')).toHaveText("Tcktr");
      const arrow = signIn.locator("svg");
      await expect(arrow).toHaveCount(1);
      expect(
        isMirrored(await iconOrientation(arrow)),
        "Arabic lobby sign-in arrow is mirrored",
      ).toBe(true);
      await expectNoHorizontalOverflow(page, width);
      await settle(page);
      await expectNoBlockingAxe(page);
    }
  });
});
