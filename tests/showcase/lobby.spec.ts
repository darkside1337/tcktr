import { spawn, type ChildProcess } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { createServer } from "node:net";
import { join } from "node:path";
import { parseEnv } from "node:util";
import type {
  APIRequestContext,
  Locator,
  Page,
  Request,
  Response,
} from "@playwright/test";
import { box } from "@/tests/support/geometry";
import { ARABIC_LOCALE, createTestTranslator } from "@/tests/support/i18n";
import {
  expectDocumentDirection,
  expectNoHorizontalOverflow,
  setLocale,
} from "@/tests/support/rtl";
import {
  activeAssignment,
  clearDemoIssuanceLedger,
  createApiAssignment,
  DEMO_COOKIE,
  demoOriginHeaders,
  expireActiveDemoAssignments,
  exitApiAssignment,
  expect,
  expectMinTouchTarget,
  isDemoAssignmentSlug,
  LOBBY,
  LOBBY_PATH,
  missionSlugFromPath,
  setShowcaseViewport,
  startShowcase,
  test,
} from "@/tests/support/showcase";
import {
  SHOWCASE_BASE_URL,
  SHOWCASE_DIST_DIR,
} from "@/tests/support/showcase-harness";
import { waitForPageHydration } from "@/tests/support/hydration";

// Showcase lobby: SH-01 (desktop) and SH-02 (phone), POST-only start, the
// responsive Option A header/footer, normal-app Sign in link, locale switcher
// gate and reachable busy/paused/expired unavailable states.

const en = createTestTranslator("en-GB");
const ar = createTestTranslator("ar-u-ca-gregory-nu-latn");

type LobbyLocale = "en" | "ar";

const LOCALE_CASES = {
  en: {
    t: en,
    dir: "ltr",
    htmlLang: "en-GB",
    signInName: /^Sign in to Tcktr$/,
    desktopSignInText: /^Sign in to Tcktr$/,
    phoneSignInText: /^Sign in$/,
  },
  ar: {
    t: ar,
    dir: "rtl",
    htmlLang: "ar",
    signInName: /تسجيل الدخول/,
    desktopSignInText: /^تسجيل الدخول إلى\s*Tcktr$/,
    phoneSignInText: /^تسجيل الدخول$/,
  },
} as const;

function normalizedText(value: string): string {
  return value.replace(/\s+/g, " ").trim();
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

// Visible text only: drops display:none, visibility:hidden, aria-hidden and the
// clipped sr-only spans so the phone short label can be asserted apart from
// any desktop label or screen-reader suffix in the same control.
async function visibleText(locator: Locator): Promise<string> {
  return locator.evaluate((root) => {
    const hiddenCache = new Map<Element, boolean>();
    const isHidden = (element: Element): boolean => {
      const cached = hiddenCache.get(element);
      if (cached !== undefined) return cached;
      const parentHidden = element.parentElement
        ? isHidden(element.parentElement)
        : false;
      let hidden = parentHidden;
      if (!hidden) {
        const style = getComputedStyle(element);
        const clip = style.getPropertyValue("clip");
        const clipPath = style.getPropertyValue("clip-path");
        const rect = element.getBoundingClientRect();
        const clipped =
          rect.width <= 1 && rect.height <= 1 && style.overflow === "hidden";
        hidden =
          style.display === "none" ||
          style.visibility === "hidden" ||
          style.visibility === "collapse" ||
          Number(style.opacity) === 0 ||
          rect.width === 0 ||
          rect.height === 0 ||
          clipped ||
          (clipPath !== "" && clipPath !== "none") ||
          (clip !== "" && clip !== "auto");
      }
      hiddenCache.set(element, hidden);
      return hidden;
    };
    const parts: string[] = [];
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      const parent = node.parentElement;
      if (
        parent &&
        !isHidden(parent) &&
        parent.closest('[aria-hidden="true"]') === null
      ) {
        parts.push(node.textContent ?? "");
      }
    }
    return parts
      .join(" ")
      .replace(/[\u200e\u200f\u202a-\u202e\u2066-\u2069]/g, "")
      .replace(/\s+/g, " ")
      .trim();
  });
}

async function expectSignInLink(
  page: Page,
  locale: LobbyLocale,
  breakpoint: "desktop" | "phone",
): Promise<Locator> {
  const localeCase = LOCALE_CASES[locale];
  const link = page
    .locator("header")
    .getByRole("link", { name: localeCase.signInName });
  await expect(link).toHaveCount(1);
  await expect(link).toBeVisible();
  await expect(link).toHaveAttribute("href", "/login");
  expect(await link.getAttribute("target")).toBeNull();
  await expect(
    page.locator("footer").getByRole("link", { name: localeCase.signInName }),
  ).toHaveCount(0);
  const text = await visibleText(link);
  expect(text).toMatch(
    breakpoint === "desktop"
      ? localeCase.desktopSignInText
      : localeCase.phoneSignInText,
  );
  return link;
}

async function expectProjectNavLinks(
  locale: LobbyLocale,
  nav: Locator,
  { touch }: { touch: boolean },
): Promise<void> {
  const t = LOCALE_CASES[locale].t;
  const links = [
    { key: "Demo.lobby.nav.architecture", href: LOBBY.nav.Architecture },
    { key: "Demo.lobby.nav.tests", href: LOBBY.nav.Tests },
    { key: "Demo.lobby.nav.adrs", href: LOBBY.nav.ADRs },
    {
      key: "Demo.lobby.nav.designSystem",
      href: LOBBY.nav["Design system"],
    },
  ] as const;
  for (const { key, href } of links) {
    const link = nav.getByRole("link", { name: t(key), exact: true });
    await expect(link).toBeVisible();
    await expect(link).toHaveAttribute("href", href);
    if (touch) {
      await expectMinTouchTarget(link);
    }
  }
}

async function expectFourStopOutline(
  page: Page,
  locale: LobbyLocale,
): Promise<void> {
  const t = LOCALE_CASES[locale].t;
  const outline = page.getByRole("list", {
    name: t("Demo.lobby.outlineLabel"),
  });
  await expect(outline).toBeVisible();
  expect(await outline.evaluate((element) => element.tagName)).toBe("OL");
  const items = outline.locator(":scope > li");
  await expect(items).toHaveCount(4);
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
    const expected = normalizedText(keys.map((key) => t(key)).join(""));
    expect(
      normalizedText(await items.nth(index).innerText()),
      `outline stop ${index + 1} (${locale})`,
    ).toContain(expected);
  }
}

function footerLocators(page: Page, locale: LobbyLocale) {
  const t = LOCALE_CASES[locale].t;
  const footer = page.locator("footer");
  const tagline = footer
    .getByText(t("Demo.lobby.footer.tagline"), { exact: true })
    .first();
  const source = footer.getByRole("link", {
    name: new RegExp(`^${escapeRegExp(t("Demo.lobby.footer.source"))}`),
  });
  return { footer, tagline, source };
}

async function domOrderIndex(locator: Locator): Promise<number> {
  return locator.evaluate((element) => {
    const elements = Array.from(document.querySelectorAll("*"));
    return elements.indexOf(element);
  });
}

async function expectDomOrder(elements: Locator[]): Promise<void> {
  let previous = -1;
  for (const element of elements) {
    const index = await domOrderIndex(element);
    expect(index, "element exists in the DOM").toBeGreaterThanOrEqual(0);
    expect(index, "DOM order matches visual order").toBeGreaterThan(previous);
    previous = index;
  }
}

function expectHorizontalOrder(
  first: { x: number; width: number },
  second: { x: number; width: number },
  direction: "ltr" | "rtl",
): void {
  if (direction === "ltr") {
    expect(first.x + first.width).toBeLessThanOrEqual(second.x + 1);
  } else {
    expect(second.x + second.width).toBeLessThanOrEqual(first.x + 1);
  }
}

async function headerHasDivider(page: Page): Promise<boolean> {
  return page.evaluate(() => {
    const header = document.querySelector("header");
    if (!header) return false;
    const colorAlpha = (value: string): number => {
      if (value === "transparent") return 0;
      const match = /rgba?\(([^)]+)\)/.exec(value);
      if (!match) return 1;
      const parts = match[1]
        .split(/[,\s/]+/)
        .filter(Boolean)
        .map(Number);
      return parts.length >= 4 ? parts[3] : 1;
    };
    const isThinRule = (
      width: number,
      height: number,
      background: string,
      borders: Array<{ width: number; color: string }>,
    ) =>
      width > 0 &&
      width <= 2 &&
      height >= 8 &&
      height <= 80 &&
      (colorAlpha(background) > 0 ||
        borders.some(
          (border) => border.width > 0 && colorAlpha(border.color) > 0,
        ));
    const borderList = (style: CSSStyleDeclaration) => [
      {
        width: parseFloat(style.borderTopWidth) || 0,
        color: style.borderTopColor,
      },
      {
        width: parseFloat(style.borderRightWidth) || 0,
        color: style.borderRightColor,
      },
      {
        width: parseFloat(style.borderBottomWidth) || 0,
        color: style.borderBottomColor,
      },
      {
        width: parseFloat(style.borderLeftWidth) || 0,
        color: style.borderLeftColor,
      },
    ];
    const elements: Element[] = [
      header,
      ...Array.from(header.querySelectorAll("*")),
    ];
    for (const element of elements) {
      const style = getComputedStyle(element);
      const rect = element.getBoundingClientRect();
      if (
        style.display === "none" ||
        style.visibility === "hidden" ||
        Number(style.opacity) === 0 ||
        rect.width === 0 ||
        rect.height === 0
      ) {
        continue;
      }
      if (
        isThinRule(
          rect.width,
          rect.height,
          style.backgroundColor,
          borderList(style),
        )
      ) {
        return true;
      }
      for (const pseudo of ["::before", "::after"] as const) {
        const pseudoStyle = getComputedStyle(element, pseudo);
        if (
          pseudoStyle.content === "none" ||
          pseudoStyle.content === "normal"
        ) {
          continue;
        }
        const width = parseFloat(pseudoStyle.width) || 0;
        const height = parseFloat(pseudoStyle.height) || 0;
        if (width === 0 || height === 0) continue;
        if (
          isThinRule(
            width,
            height,
            pseudoStyle.backgroundColor,
            borderList(pseudoStyle),
          )
        ) {
          return true;
        }
      }
    }
    return false;
  });
}

async function expectDesktopLayout(
  page: Page,
  locale: LobbyLocale,
): Promise<void> {
  const localeCase = LOCALE_CASES[locale];
  const t = localeCase.t;
  await expectDocumentDirection(page, localeCase.dir);
  await expect(page.locator("html")).toHaveAttribute(
    "lang",
    localeCase.htmlLang,
  );

  const header = page.locator("header");
  await expect(header).toBeVisible();
  const brand = header.getByRole("link", {
    name: t("Demo.lobby.homeLabel"),
  });
  await expect(brand).toBeVisible();
  await expect(brand).toHaveAttribute("href", "/");

  const nav = page.getByRole("navigation", { name: t("Demo.lobby.navLabel") });
  await expect(nav).toHaveCount(1);
  await expect(nav).toBeVisible();
  expect(
    await nav.evaluate((element) => Boolean(element.closest("header"))),
  ).toBe(true);
  await expectProjectNavLinks(locale, nav, { touch: false });
  await expectFourStopOutline(page, locale);

  const switcher = header.getByRole("radiogroup", {
    name: t("Common.language.label"),
  });
  await expect(switcher).toBeVisible();
  const signIn = await expectSignInLink(page, locale, "desktop");

  const { footer, tagline, source } = footerLocators(page, locale);
  await expect(footer.getByRole("navigation")).toHaveCount(0);
  await expect(footer.getByRole("link")).toHaveCount(1);
  await expect(tagline).toBeVisible();
  await expect(source).toBeVisible();
  await expect(source).toHaveAttribute("href", LOBBY.source);
  await expect(
    footer.getByRole("link", { name: localeCase.signInName }),
  ).toHaveCount(0);

  expect(
    await headerHasDivider(page),
    "desktop header shows the utility divider",
  ).toBe(true);

  await expectDomOrder([brand, nav, switcher, signIn]);
  await expectDomOrder([tagline, source]);
  const brandBox = await box(brand);
  const navBox = await box(nav);
  const switcherBox = await box(switcher);
  const signInBox = await box(signIn);
  expectHorizontalOrder(brandBox, navBox, localeCase.dir);
  expectHorizontalOrder(navBox, switcherBox, localeCase.dir);
  expectHorizontalOrder(switcherBox, signInBox, localeCase.dir);
  const taglineBox = await box(tagline);
  const sourceBox = await box(source);
  expectHorizontalOrder(taglineBox, sourceBox, localeCase.dir);
}

async function expectPhoneLayout(
  page: Page,
  locale: LobbyLocale,
  width: number,
): Promise<void> {
  const localeCase = LOCALE_CASES[locale];
  const t = localeCase.t;
  await expectDocumentDirection(page, localeCase.dir);
  await expect(page.locator("html")).toHaveAttribute(
    "lang",
    localeCase.htmlLang,
  );

  const header = page.locator("header");
  await expect(header).toBeVisible();
  const brand = header.getByRole("link", {
    name: t("Demo.lobby.homeLabel"),
  });
  await expect(brand).toBeVisible();
  await expect(brand).toHaveAttribute("href", "/");
  const switcher = header.getByRole("radiogroup", {
    name: t("Common.language.label"),
  });
  await expect(switcher).toBeVisible();
  const signIn = await expectSignInLink(page, locale, "phone");
  await expect(header.getByRole("navigation")).toHaveCount(0);

  const nav = page.getByRole("navigation", { name: t("Demo.lobby.navLabel") });
  await expect(nav).toHaveCount(1);
  await expect(nav).toBeVisible();
  expect(
    await nav.evaluate((element) => Boolean(element.closest("footer"))),
  ).toBe(true);
  await expectProjectNavLinks(locale, nav, { touch: true });
  await expectFourStopOutline(page, locale);

  const { footer, tagline, source } = footerLocators(page, locale);
  await expect(tagline).toBeVisible();
  await expect(source).toBeVisible();
  await expect(source).toHaveAttribute("href", LOBBY.source);
  await expectMinTouchTarget(source);
  await expect(
    footer.getByRole("link", { name: localeCase.signInName }),
  ).toHaveCount(0);

  await expectDomOrder([brand, switcher, signIn]);
  await expectDomOrder([tagline, nav, source]);
  const taglineBox = await box(tagline);
  const navBox = await box(nav);
  const sourceBox = await box(source);
  expect(taglineBox.y).toBeLessThan(navBox.y);
  expect(navBox.y).toBeLessThan(sourceBox.y);

  await expectNoHorizontalOverflow(page, width);
  for (const [name, control] of [
    ["brand", brand],
    ["switcher", switcher],
    ["sign in", signIn],
  ] as const) {
    const controlBox = await box(control);
    expect(
      controlBox.x,
      `${name} stays inside the left edge`,
    ).toBeGreaterThanOrEqual(-1);
    expect(
      controlBox.x + controlBox.width,
      `${name} stays inside the right edge`,
    ).toBeLessThanOrEqual(width + 1);
  }
}

type FlagOffServer = { url: string; stop: () => Promise<void> };

function getFreePort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const server = createServer();
    server.on("error", reject);
    server.listen(0, "127.0.0.1", () => {
      const address = server.address();
      if (typeof address !== "object" || address === null) {
        server.close(() =>
          reject(new Error("Could not allocate a local port")),
        );
        return;
      }
      const { port } = address;
      server.close((error) => {
        if (error) reject(error);
        else resolve(port);
      });
    });
  });
}

// The showcase webServer pins I18N_ARABIC_ENABLED=1. To exercise the product's
// flag-off fallback in real e2e, start a second production server from the
// already-built showcase dist with the same local env except the flag. The
// inlined NEXT_PUBLIC_APP_URL stays at the showcase origin for build parity.
async function startFlagOffServer(): Promise<FlagOffServer> {
  if (!existsSync(".env.test")) {
    throw new Error("flag-off showcase server needs .env.test");
  }
  if (!existsSync(join(SHOWCASE_DIST_DIR, "BUILD_ID"))) {
    throw new Error(
      `flag-off showcase server needs the showcase build at ${SHOWCASE_DIST_DIR}`,
    );
  }
  const fileEnv = parseEnv(readFileSync(".env.test", "utf8"));
  const port = await getFreePort();
  const url = `http://127.0.0.1:${port}`;
  const env: NodeJS.ProcessEnv = {
    ...process.env,
    ...fileEnv,
    DEMO_ENABLED: "1",
    DEMO_SIGN_IN_URL: "/login",
    DEMO_UPLOADS_ENABLED: "0",
    E2E_TEST_AUTH: "1",
    I18N_ARABIC_ENABLED: "0",
    NEXT_PUBLIC_APP_URL: SHOWCASE_BASE_URL,
    NEXT_DIST_DIR: SHOWCASE_DIST_DIR,
    NODE_ENV: "production",
  };
  const pnpm = process.platform === "win32" ? "pnpm.cmd" : "pnpm";
  const child: ChildProcess = spawn(
    pnpm,
    [
      "exec",
      "next",
      "start",
      "--hostname",
      "127.0.0.1",
      "--port",
      String(port),
    ],
    {
      cwd: process.cwd(),
      env,
      stdio: ["ignore", "pipe", "pipe"],
      detached: process.platform !== "win32",
    },
  );
  let output = "";
  child.stdout?.on("data", (chunk: Buffer) => {
    output += chunk.toString();
  });
  child.stderr?.on("data", (chunk: Buffer) => {
    output += chunk.toString();
  });
  let exited = false;
  let exitDetail = "";
  child.on("error", (error) => {
    exited = true;
    exitDetail = error.message;
  });
  child.on("exit", (code, signal) => {
    exited = true;
    exitDetail = `code ${code ?? "null"}, signal ${signal ?? "none"}`;
  });
  const stop = async (): Promise<void> => {
    if (exited) return;
    try {
      if (process.platform !== "win32" && child.pid) {
        process.kill(-child.pid, "SIGTERM");
      } else {
        child.kill("SIGTERM");
      }
    } catch {
      // already gone
    }
    const deadline = Date.now() + 5000;
    while (!exited && Date.now() < deadline) {
      await new Promise((resolve) => setTimeout(resolve, 100));
    }
    if (!exited) {
      try {
        if (process.platform !== "win32" && child.pid) {
          process.kill(-child.pid, "SIGKILL");
        } else {
          child.kill("SIGKILL");
        }
      } catch {
        // already gone
      }
    }
  };
  const deadline = Date.now() + 60_000;
  while (Date.now() < deadline) {
    if (exited) {
      await stop();
      throw new Error(
        `flag-off server exited early (${exitDetail}):\n${output}`,
      );
    }
    try {
      const response = await fetch(`${url}/`);
      if (response.status === 200) return { url, stop };
    } catch {
      // not listening yet
    }
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
  await stop();
  throw new Error(`flag-off server did not become ready:\n${output}`);
}

test.describe("showcase lobby", () => {
  test("desktop and phone render the approved copy, real links, ordered outline, skip link and phone targets", async ({
    page,
  }) => {
    for (const viewport of ["desktop", "phone"] as const) {
      await setShowcaseViewport(page, viewport);
      await page.goto(LOBBY_PATH);

      await expect(
        page.getByRole("heading", { level: 1, name: LOBBY.title }),
      ).toBeVisible();
      await expect(page.getByText(LOBBY.eyebrow)).toBeVisible();
      await expect(page.getByText(LOBBY.lead)).toBeVisible();
      await expect(page.getByText(LOBBY.caption)).toBeVisible();

      // One primary CTA, named exactly as the approved frame.
      const cta = page.getByRole("button", { name: LOBBY.cta, exact: true });
      await expect(cta).toHaveCount(1);
      await expect(cta).toBeVisible();
      await expect(page.getByRole("link", { name: LOBBY.cta })).toHaveCount(0);

      // Real destinations for Architecture, Tests, ADRs, Design system and
      // the source repository.
      const nav = page.getByRole("navigation", { name: "Project links" });
      await expect(nav).toBeVisible();
      for (const [label, href] of Object.entries(LOBBY.nav)) {
        const link = nav.getByRole("link", { name: label, exact: true });
        await expect(link).toBeVisible();
        await expect(link).toHaveAttribute("href", href);
      }
      const source = page.getByRole("link", {
        name: new RegExp(`^${LOBBY.sourceLabel}`),
      });
      await expect(source).toBeVisible();
      await expect(source).toHaveAttribute("href", LOBBY.source);
      await expect(
        page.getByRole("link", { name: "Tcktr home" }),
      ).toHaveAttribute("href", "/");

      // Ordered tour outline with the four approved stops.
      const outline = page.getByRole("list", { name: LOBBY.outlineLabel });
      await expect(outline).toBeVisible();
      expect(await outline.evaluate((element) => element.tagName)).toBe("OL");
      const items = outline.locator(":scope > li");
      await expect(items).toHaveCount(LOBBY.outline.length);
      for (const [index, expected] of LOBBY.outline.entries()) {
        expect(normalizedText(await items.nth(index).innerText())).toContain(
          expected,
        );
      }

      // Proof copy carries the cleanup-sweep wording and all three claims.
      for (const proof of LOBBY.proof) {
        await expect(
          page.getByText(proof.title, { exact: true }),
        ).toBeVisible();
        await expect(page.getByText(proof.body, { exact: true })).toBeVisible();
      }

      // Skip link is the first focus stop and targets the main landmark.
      const skip = page.getByRole("link", {
        name: LOBBY.skip,
        exact: true,
      });
      await expect(skip).toHaveAttribute("href", "#main");
      await page.keyboard.press("Tab");
      await expect(skip).toBeFocused();
      await expect(skip).toBeVisible();

      if (viewport === "phone") {
        await expectNoHorizontalOverflow(page, 390);
        await expectMinTouchTarget(cta);
        for (const label of Object.keys(LOBBY.nav)) {
          await expectMinTouchTarget(
            nav.getByRole("link", { name: label, exact: true }),
          );
        }
        await expectMinTouchTarget(source);
      }
    }
  });

  test("unauthenticated lobby Sign in link opens /login in the same tab without creating a demo assignment", async ({
    page,
  }) => {
    const demoRequests: string[] = [];
    let popups = 0;
    const onRequest = (request: Request) => {
      if (new URL(request.url()).pathname.startsWith("/api/demo/")) {
        demoRequests.push(request.url());
      }
    };
    const onPopup = () => {
      popups += 1;
    };
    page.on("request", onRequest);
    page.on("popup", onPopup);
    try {
      for (const viewport of ["desktop", "phone"] as const) {
        await setShowcaseViewport(page, viewport);
        await page.goto(LOBBY_PATH);
        await expect(
          page.getByRole("heading", { level: 1, name: LOBBY.title }),
        ).toBeVisible();
        const cookiesBefore = await page.context().cookies();
        expect(
          cookiesBefore.some((cookie) => cookie.name === DEMO_COOKIE),
        ).toBe(false);

        const signIn = await expectSignInLink(page, "en", viewport);
        const pagesBefore = page.context().pages().length;
        await Promise.all([
          page.waitForURL((url) => url.pathname === "/login"),
          signIn.click(),
        ]);
        expect(new URL(page.url()).pathname).toBe("/login");
        expect(page.context().pages().length).toBe(pagesBefore);
        expect(popups).toBe(0);
        const cookiesAfter = await page.context().cookies();
        expect(cookiesAfter.some((cookie) => cookie.name === DEMO_COOKIE)).toBe(
          false,
        );
        expect(demoRequests).toEqual([]);
      }
    } finally {
      page.off("request", onRequest);
      page.off("popup", onPopup);
    }
  });

  test("language switcher stays in the header, preserves the busy query without demo side effects and switches back", async ({
    page,
  }) => {
    for (const viewport of ["desktop", "phone"] as const) {
      await setShowcaseViewport(page, viewport);
      await page.goto(`${LOBBY_PATH}?demo=busy`);
      const switcher = page.getByRole("radiogroup", {
        name: en("Common.language.label"),
      });
      await expect(switcher).toBeVisible();
      expect(
        await switcher.evaluate((element) =>
          Boolean(element.closest("header")),
        ),
      ).toBe(true);
    }

    await setShowcaseViewport(page, "desktop");
    const demoRequests: Array<{ method: string; pathname: string }> = [];
    const onRequest = (request: Request) => {
      const url = new URL(request.url());
      if (url.pathname.startsWith("/api/demo/")) {
        demoRequests.push({ method: request.method(), pathname: url.pathname });
      }
    };
    page.on("request", onRequest);
    try {
      await page.goto(`${LOBBY_PATH}?demo=busy`);
      await waitForPageHydration(page);
      await expect(
        page.getByRole("heading", {
          level: 1,
          name: en("Demo.states.busy.title"),
        }),
      ).toBeVisible();
      expect(new URL(page.url()).search).toBe("?demo=busy");
      expect(
        (await page.context().cookies()).some(
          (cookie) => cookie.name === DEMO_COOKIE,
        ),
      ).toBe(false);

      const englishSwitcher = page.getByRole("radiogroup", {
        name: en("Common.language.label"),
      });
      const toArabic = page.waitForEvent("load");
      await englishSwitcher.locator('label[lang="ar"]').click();
      await toArabic;
      await waitForPageHydration(page);

      const arabicUrl = new URL(page.url());
      expect(arabicUrl.pathname).toBe(LOBBY_PATH);
      expect(arabicUrl.search).toBe("?demo=busy");
      await expect(page.locator("html")).toHaveAttribute("dir", "rtl");
      await expect(page.locator("html")).toHaveAttribute("lang", "ar");
      await expect(
        page.getByRole("heading", {
          level: 1,
          name: ar("Demo.states.busy.title"),
        }),
      ).toBeVisible();
      const arabicSwitcher = page.getByRole("radiogroup", {
        name: ar("Common.language.label"),
      });
      await expect(arabicSwitcher).toBeVisible();
      expect(
        await arabicSwitcher.evaluate((element) =>
          Boolean(element.closest("header")),
        ),
      ).toBe(true);
      await expect(
        arabicSwitcher.locator('label[lang="ar"] input'),
      ).toBeChecked();
      expect(
        (await page.context().cookies()).some(
          (cookie) => cookie.name === DEMO_COOKIE,
        ),
      ).toBe(false);

      const toEnglish = page.waitForEvent("load");
      await arabicSwitcher.locator('label[lang="en"]').click();
      await toEnglish;
      await waitForPageHydration(page);

      const backUrl = new URL(page.url());
      expect(backUrl.pathname).toBe(LOBBY_PATH);
      expect(backUrl.search).toBe("?demo=busy");
      await expect(page.locator("html")).toHaveAttribute("dir", "ltr");
      await expect(
        page.getByRole("heading", {
          level: 1,
          name: en("Demo.states.busy.title"),
        }),
      ).toBeVisible();
      await expect(
        page.getByRole("radiogroup", { name: en("Common.language.label") }),
      ).toBeVisible();
      expect(
        (await page.context().cookies()).some(
          (cookie) => cookie.name === DEMO_COOKIE,
        ),
      ).toBe(false);
      expect(
        demoRequests.filter((request) => request.method !== "GET"),
      ).toEqual([]);
      expect(
        demoRequests.filter(
          (request) => request.pathname === "/api/demo/start",
        ),
      ).toEqual([]);
    } finally {
      page.off("request", onRequest);
    }
  });

  test("Arabic switcher is absent with the flag off, saved Arabic falls back to English and Sign in still works", async ({
    page,
  }) => {
    test.setTimeout(120_000);
    const server = await startFlagOffServer();
    try {
      await page.setViewportSize({ width: 1440, height: 900 });
      await page.goto(`${server.url}${LOBBY_PATH}`);
      await expect(
        page.getByRole("heading", { level: 1, name: LOBBY.title }),
      ).toBeVisible();
      await expect(page.getByRole("radiogroup")).toHaveCount(0);
      await expect(page.locator("header").getByRole("radiogroup")).toHaveCount(
        0,
      );
      await expectSignInLink(page, "en", "desktop");

      await setLocale(page.context(), server.url, ARABIC_LOCALE);
      await page.goto(`${server.url}${LOBBY_PATH}`);
      await expect(
        page.getByRole("heading", { level: 1, name: LOBBY.title }),
      ).toBeVisible();
      await expect(
        page.getByRole("button", { name: LOBBY.cta, exact: true }),
      ).toBeVisible();
      await expect(
        page.getByRole("heading", { level: 1, name: ar("Demo.lobby.title") }),
      ).toHaveCount(0);
      await expect(page.locator("html")).toHaveAttribute("dir", "ltr");
      await expect(page.locator("html")).not.toHaveAttribute("lang", "ar");
      await expect(page.getByRole("radiogroup")).toHaveCount(0);
      await expectSignInLink(page, "en", "desktop");

      await page.setViewportSize({ width: 390, height: 844 });
      await page.goto(`${server.url}${LOBBY_PATH}`);
      await expect(
        page.getByRole("heading", { level: 1, name: LOBBY.title }),
      ).toBeVisible();
      await expect(
        page.getByRole("button", { name: LOBBY.cta, exact: true }),
      ).toBeVisible();
      await expect(page.getByRole("radiogroup")).toHaveCount(0);
      const signIn = await expectSignInLink(page, "en", "phone");
      const nav = page.getByRole("navigation", {
        name: en("Demo.lobby.navLabel"),
      });
      await expect(nav).toHaveCount(1);
      expect(
        await nav.evaluate((element) => Boolean(element.closest("footer"))),
      ).toBe(true);

      let popups = 0;
      const onPopup = () => {
        popups += 1;
      };
      page.on("popup", onPopup);
      try {
        const pagesBefore = page.context().pages().length;
        await Promise.all([
          page.waitForURL(
            (url) => url.origin === server.url && url.pathname === "/login",
          ),
          signIn.click(),
        ]);
        expect(new URL(page.url()).origin).toBe(server.url);
        expect(new URL(page.url()).pathname).toBe("/login");
        expect(page.context().pages().length).toBe(pagesBefore);
        expect(popups).toBe(0);
      } finally {
        page.off("popup", onPopup);
      }
      expect(
        (await page.context().cookies()).some(
          (cookie) => cookie.name === DEMO_COOKIE,
        ),
      ).toBe(false);
    } finally {
      await server.stop();
    }
  });

  test("phone EN and AR at 390 and 320 keep header controls, move project links to the footer and avoid overflow", async ({
    page,
    baseURL,
  }) => {
    const base = baseURL ?? SHOWCASE_BASE_URL;
    for (const locale of ["en", "ar"] as const) {
      await setLocale(page.context(), base, locale);
      for (const width of [390, 320]) {
        await page.setViewportSize({ width, height: 844 });
        await page.goto(LOBBY_PATH);
        await expectPhoneLayout(page, locale, width);
      }
    }
  });

  test("desktop keeps project links and the divider in the header with only tagline and source in the footer", async ({
    page,
    baseURL,
  }) => {
    const base = baseURL ?? SHOWCASE_BASE_URL;
    await page.setViewportSize({ width: 1440, height: 900 });
    for (const locale of ["en", "ar"] as const) {
      await setLocale(page.context(), base, locale);
      await page.goto(LOBBY_PATH);
      await expectDesktopLayout(page, locale);
    }
  });

  test("busy, paused and expired states share the lobby header and footer placement", async ({
    page,
    baseURL,
  }) => {
    await setLocale(page.context(), baseURL ?? SHOWCASE_BASE_URL, "en");
    const states = [
      { demo: "busy", titleKey: "Demo.states.busy.title" },
      { demo: "paused", titleKey: "Demo.states.paused.title" },
      { demo: "expired", titleKey: "Demo.states.expired.title" },
    ] as const;
    for (const viewport of ["desktop", "phone"] as const) {
      await setShowcaseViewport(page, viewport);
      for (const { demo, titleKey } of states) {
        await page.goto(`${LOBBY_PATH}?demo=${demo}`);
        await expect(
          page.getByRole("heading", { level: 1, name: en(titleKey) }),
        ).toBeVisible();
        await expect(
          page
            .locator("header")
            .getByRole("radiogroup", { name: en("Common.language.label") }),
        ).toBeVisible();
        await expectSignInLink(page, "en", viewport);
        const nav = page.getByRole("navigation", {
          name: en("Demo.lobby.navLabel"),
        });
        await expect(nav).toHaveCount(1);
        await expect(nav).toBeVisible();
        if (viewport === "desktop") {
          expect(
            await nav.evaluate((element) => Boolean(element.closest("header"))),
          ).toBe(true);
          await expect(
            page.locator("footer").getByRole("navigation"),
          ).toHaveCount(0);
          expect(await headerHasDivider(page)).toBe(true);
        } else {
          expect(
            await nav.evaluate((element) => Boolean(element.closest("footer"))),
          ).toBe(true);
          await expect(
            page.locator("header").getByRole("navigation"),
          ).toHaveCount(0);
          await expectNoHorizontalOverflow(page, 390);
        }
      }
    }
  });

  test("GET /api/demo/start is rejected without provisioning; the CTA POST creates an assignment and redirects to TCK-1046", async ({
    page,
  }) => {
    const getResponse = await page
      .context()
      .request.get(`${SHOWCASE_BASE_URL}/api/demo/start`, {
        headers: demoOriginHeaders(),
        maxRedirects: 0,
        failOnStatusCode: false,
      });
    expect(getResponse.status()).toBe(405);
    expect(getResponse.headers().location).toBeUndefined();
    expect(getResponse.headers()["set-cookie"] ?? "").not.toContain(
      DEMO_COOKIE,
    );
    const cookiesAfterGet = await page.context().cookies();
    expect(cookiesAfterGet.some((cookie) => cookie.name === DEMO_COOKIE)).toBe(
      false,
    );

    await page.goto(LOBBY_PATH);
    await expect(page.locator('[aria-label="Live sandbox"]')).toHaveCount(0);

    // The first real start succeeds: the rejected GET consumed no slot and
    // created no assignment.
    await setShowcaseViewport(page, "desktop");
    await startShowcase(page);
    const { missionPath } = activeAssignment(page);
    await expect(page).toHaveURL((url) => url.pathname === missionPath);
    await expect(page.locator('[aria-label="Live sandbox"]')).toBeVisible();
  });

  test("busy lobby shows the approved all-demos-busy StateSurface with no-store", async ({
    page,
    playwright,
  }) => {
    test.setTimeout(180_000);
    const contexts: APIRequestContext[] = [];
    try {
      for (let index = 0; index < 8; index += 1) {
        const context = await playwright.request.newContext({
          baseURL: SHOWCASE_BASE_URL,
        });
        contexts.push(context);
        const started = await createApiAssignment(context);
        expect([302, 303, 307]).toContain(started.status);
        const location = new URL(
          started.headers.location ?? "",
          SHOWCASE_BASE_URL,
        ).pathname;
        const slug = missionSlugFromPath(location);
        expect(
          slug,
          `API start ${index + 1} redirects to a Harbour Supply mission path (${location})`,
        ).not.toBeNull();
        if (!slug) {
          throw new Error(`Unexpected start redirect location: ${location}`);
        }
        expect(
          isDemoAssignmentSlug(slug),
          `API start ${index + 1} slug is a Harbour Supply slug (${slug})`,
        ).toBe(true);
        expect(started.headers["cache-control"] ?? "").toContain("no-store");
      }

      await setShowcaseViewport(page, "desktop");
      await page.goto(LOBBY_PATH);
      const startResponseHeaders: Array<Record<string, string>> = [];
      const onResponse = (response: Response) => {
        if (new URL(response.url()).pathname === "/api/demo/start") {
          startResponseHeaders.push(response.headers());
        }
      };
      page.on("response", onResponse);
      try {
        await page.getByRole("button", { name: LOBBY.cta }).click();
        await expect(
          page.getByRole("heading", { name: "All demos are busy" }),
        ).toBeVisible();
      } finally {
        page.off("response", onResponse);
      }

      await expect(
        page.getByText(
          "Every live workspace is private while it runs. Try again in a short while.",
        ),
      ).toBeVisible();
      await expect(
        page.getByRole("navigation", { name: "Project links" }),
      ).toBeVisible();
      expect(startResponseHeaders.at(-1)?.["cache-control"] ?? "").toContain(
        "no-store",
      );
      const cookie = (await page.context().cookies()).find(
        (candidate) => candidate.name === DEMO_COOKIE,
      );
      expect(cookie).toBeUndefined();
    } finally {
      for (const context of contexts) {
        try {
          await exitApiAssignment(context);
        } finally {
          await context.dispose();
        }
      }
      await clearDemoIssuanceLedger();
    }
  });

  test("an expired assignment returns to the lobby expired StateSurface", async ({
    page,
  }) => {
    test.setTimeout(90_000);
    await setShowcaseViewport(page, "desktop");
    await startShowcase(page);
    const { missionPath } = activeAssignment(page);
    await expireActiveDemoAssignments();

    await page.goto(missionPath);
    await expect(
      page.getByRole("heading", { name: "This workspace has expired" }),
    ).toBeVisible({ timeout: 15_000 });
    await expect(
      page.getByText(
        "Demo workspaces are short-lived. Start a fresh one to continue the tour.",
      ),
    ).toBeVisible();
  });
});
