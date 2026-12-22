import {
  expect,
  type BrowserContext,
  type Locator,
  type Page,
} from "@playwright/test";
import { settle } from "./geometry";

// The non-production RTL test locale: English copy, dir="rtl". It never
// depends on the Arabic release flag, so Phase 1 layout work is testable
// before any Arabic catalog exists.
export const PSEUDO_RTL = "pseudo-rtl";
export const ENGLISH = "en";

export async function setLocale(
  context: BrowserContext,
  baseURL: string | undefined,
  value: string,
) {
  if (!baseURL) {
    throw new Error("setLocale requires the project baseURL");
  }
  await context.addCookies([
    {
      name: "tcktr_locale",
      value,
      url: baseURL,
    },
  ]);
}

export async function localeCookie(context: BrowserContext) {
  return (await context.cookies()).find(
    (cookie) => cookie.name === "tcktr_locale",
  );
}

// The locale action's cookie contract (plan §4 Phase 4): path-wide, Lax,
// HttpOnly and one year. Secure follows NODE_ENV, and this suite serves a
// production build, so the action sets it even on loopback.
export async function expectLocaleCookie(
  context: BrowserContext,
  value: string,
) {
  const cookie = await localeCookie(context);
  expect(cookie, "the tcktr_locale cookie is set").toBeDefined();
  expect(cookie?.value).toBe(value);
  expect(cookie?.path).toBe("/");
  expect(cookie?.sameSite).toBe("Lax");
  expect(cookie?.httpOnly).toBe(true);
  expect(cookie?.secure).toBe(true);
  const oneYearMs = 365 * 24 * 60 * 60 * 1000;
  expect(
    Math.abs((cookie?.expires ?? 0) * 1000 - (Date.now() + oneYearMs)),
    "the locale cookie expires about a year from now",
  ).toBeLessThan(5 * 60 * 1000);
}

export async function expectDocumentDirection(
  page: Page,
  direction: "ltr" | "rtl",
) {
  await expect(page.locator("html")).toHaveAttribute("dir", direction);
}

export async function expectNoHorizontalOverflow(page: Page, width: number) {
  await settle(page);
  const overflow = await page.evaluate(() => ({
    document: document.documentElement.scrollWidth,
    body: document.body.scrollWidth,
  }));
  expect(
    overflow.document,
    "document horizontal overflow (scrollWidth)",
  ).toBeLessThanOrEqual(width);
  expect(
    overflow.body,
    "body horizontal overflow (scrollWidth)",
  ).toBeLessThanOrEqual(width);
}

export type IconOrientation = {
  transform: string;
  rotate: string;
  scale: string;
  translate: string;
};

// Tailwind v4's rotate/scale/translate utilities set the individual transform
// properties, so a mirror can live in `rotate: 180deg` while legacy
// `transform` stays "none". Read every property, never just transform.
export async function iconOrientation(
  locator: Locator,
): Promise<IconOrientation> {
  return locator.evaluate((element) => {
    const style = getComputedStyle(element);
    return {
      transform: style.transform,
      rotate: style.rotate,
      scale: style.scale,
      translate: style.translate,
    };
  });
}

function rotationDegrees(orientation: IconOrientation): number | null {
  if (orientation.transform !== "none") {
    const matrix = /^matrix\(([^)]+)\)$/.exec(orientation.transform);
    if (!matrix) return null;
    const [a, b] = matrix[1].split(",").map((part) => Number(part.trim()));
    if (Number.isNaN(a) || Number.isNaN(b)) return null;
    return ((Math.atan2(b, a) * 180) / Math.PI + 360) % 360;
  }
  const rotate = /^(-?[\d.]+)deg$/.exec(orientation.rotate.trim());
  if (!rotate) return null;
  return ((Number(rotate[1]) % 360) + 360) % 360;
}

// A mirrored directional glyph is turned half a turn (or flipped on the x
// axis). Either expression is real visual mirroring; both are asserted.
export function isMirrored(orientation: IconOrientation): boolean {
  const degrees = rotationDegrees(orientation);
  if (degrees !== null && Math.abs(degrees - 180) < 0.5) return true;
  const [scaleX] = orientation.scale.trim().split(/\s+/);
  return scaleX !== undefined && scaleX !== "none" && Number(scaleX) < 0;
}

function isIdentity(value: string): boolean {
  const trimmed = value.trim();
  if (trimmed === "" || trimmed === "none") return true;
  return trimmed
    .split(/\s+/)
    .every((part) => /^0(?:px|%|deg)?$/.test(part) || part === "1");
}

export function isUnmirrored(orientation: IconOrientation): boolean {
  return (
    orientation.transform === "none" &&
    isIdentity(orientation.rotate) &&
    isIdentity(orientation.scale) &&
    isIdentity(orientation.translate)
  );
}

// Font requests are only observable while the page loads, so the listener is
// installed before navigation and the collected URLs are read afterwards.
export function trackFontRequests(page: Page): () => string[] {
  const urls: string[] = [];
  page.on("request", (request) => {
    if (
      request.resourceType() === "font" ||
      /\.(?:woff2?|ttf|otf)(?:[?#]|$)/i.test(request.url())
    ) {
      urls.push(request.url());
    }
  });
  return () => urls;
}

// Every font face the document declares, with its load status: a face that is
// merely declared (status "unloaded") has not been downloaded or used.
export async function fontFaces(
  page: Page,
): Promise<{ family: string; status: string }[]> {
  return page.evaluate(() => {
    const faces: { family: string; status: string }[] = [];
    for (const face of document.fonts) {
      faces.push({
        family: face.family.replace(/["']/g, ""),
        status: face.status,
      });
    }
    return faces;
  });
}

// The families actually applied to the document's text-bearing roots.
export async function usedFontFamilies(page: Page): Promise<string[]> {
  return page.evaluate(() =>
    [document.documentElement, document.body].map(
      (element) => getComputedStyle(element).fontFamily,
    ),
  );
}

export function isArabicFontFamily(value: string): boolean {
  return /arabic|plex/i.test(value);
}
