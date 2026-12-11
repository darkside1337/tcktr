import AxeBuilder from "@axe-core/playwright";
import { expect, type Page } from "@playwright/test";

// One severity gate for every surface: only serious and critical violations
// block. Specs call this after the page has settled, never mid-navigation.
export async function expectNoBlockingAxe(page: Page) {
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
