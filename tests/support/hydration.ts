import type { Locator } from "@playwright/test";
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
