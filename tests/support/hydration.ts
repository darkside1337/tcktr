import type { Locator, Page } from "@playwright/test";
import { APP_READY_ATTRIBUTE, isAppReady } from "@/lib/app-ready";
import { expect } from "./run";

// Waits for the app-owned hydration marker written by <AppReady>. Polling the
// URL pair in one evaluation keeps a navigation from being judged against the
// location of a different document, and the search string makes a
// query-only navigation wait for its own commit.
export async function waitForPageHydration(page: Page) {
  await expect
    .poll(
      async () => {
        const state = await page.evaluate((attribute) => {
          return {
            marker: document.documentElement.getAttribute(attribute),
            pathname: window.location.pathname,
            search: window.location.search,
          };
        }, APP_READY_ATTRIBUTE);
        return isAppReady(state.marker, state.pathname, state.search);
      },
      { timeout: 15_000 },
    )
    .toBe(true);
}

// A ready page plus the target's own actionability: the marker proves React
// hydrated the route, and these prove this control is mounted and usable.
export async function waitForHydration(locator: Locator) {
  await waitForPageHydration(locator.page());
  await expect(locator).toBeAttached();
  await expect(locator).toBeEnabled();
}
