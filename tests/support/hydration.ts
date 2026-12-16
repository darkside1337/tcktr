import type { Locator, Page } from "@playwright/test";
import { expect } from "./run";

// A full page load is interactive to Playwright before React has hydrated the
// server-rendered select; acting then lets the replayed change event read the
// mount-time default. Wait until the element carries React's props with the
// live change handler attached.
export async function waitForHydration(select: Locator) {
  await expect
    .poll(
      () =>
        select.evaluate((element) =>
          Object.entries(element).some(([key, value]) => {
            if (!key.startsWith("__reactProps$")) {
              return false;
            }
            const props = value as { onChange?: unknown } | null;
            return typeof props?.onChange === "function";
          }),
        ),
      { timeout: 15_000 },
    )
    .toBe(true);
}

// Hydration proxy: a handler-bearing element inside main. The first update
// after hydration attaches React props to the client subtree; acting before
// that replays the event against mount-time defaults.
export async function waitForPageHydration(page: Page) {
  await expect
    .poll(
      () =>
        page.locator("main").evaluate((root) => {
          const hasHandler = (element: Element) =>
            Object.entries(element).some(([key, value]) => {
              if (
                !key.startsWith("__reactProps$") ||
                value === null ||
                typeof value !== "object"
              ) {
                return false;
              }
              const props = value as Record<string, unknown>;
              return (
                typeof props.onClick === "function" ||
                typeof props.onChange === "function" ||
                typeof props.onSubmit === "function" ||
                typeof props.action === "function"
              );
            });
          return (
            hasHandler(root) ||
            Array.from(root.querySelectorAll("*")).some(hasHandler)
          );
        }),
      { timeout: 15_000 },
    )
    .toBe(true);
}
