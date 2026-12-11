import { type Locator, type Page } from "@playwright/test";

// Web fonts change layout after first paint. Wait for them and for two frames
// so a geometry read never measures the pre-font, pre-layout box.
export async function settle(page: Page) {
  await page.evaluate(async () => {
    await document.fonts.ready;
    await new Promise<void>((resolve) => {
      requestAnimationFrame(() => requestAnimationFrame(() => resolve()));
    });
  });
}

// Every geometry assertion is about a real, visible box; a null box is a bug
// in the page or the selector, not a test value to compare against.
export async function box(locator: Locator) {
  await settle(locator.page());
  const measured = await locator.boundingBox();
  if (!measured) {
    throw new Error(`Expected a bounding box for ${locator}`);
  }
  return measured;
}
