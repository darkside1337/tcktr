import AxeBuilder from "@axe-core/playwright";
import { expect, type Page } from "@playwright/test";

// One severity gate for every surface: only serious and critical violations
// block. Specs call this after the page has settled, never mid-navigation.
export async function expectNoBlockingAxe(page: Page) {
  // Next clears document.title between a Server Action refresh and the
  // metadata row that restores it (vercel/next.js#103000). Wait until the
  // title returns so the scan lands after the transition, not in the gap.
  await expect(page).toHaveTitle(/\S/);

  const results = await new AxeBuilder({ page }).analyze();
  const blocking = results.violations.filter(
    (violation) =>
      violation.impact === "serious" || violation.impact === "critical",
  );

  expect(
    blocking.map((violation) => ({
      id: violation.id,
      nodes: violation.nodes.length,
    })),
  ).toEqual([]);
}
