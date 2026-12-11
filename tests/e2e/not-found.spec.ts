import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { isValidElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import pg from "pg";
import AppError from "../../app/error";
import { OrganisationFixtures, type E2eUser } from "./organisations-fixtures";

const P21_HEADING = "This page does not exist";
const P21_EXIT = "Go to organisations";

async function expectNoBlockingAxe(page: Page) {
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

// P-21 is one surface for every unavailable resource: same status, same
// heading, same exit, and none of the organisation chrome.
async function expectP21Surface(page: Page, responseStatus: number) {
  expect(responseStatus).toBe(404);
  await expect(
    page.getByRole("heading", { level: 1, name: P21_HEADING }),
  ).toBeVisible();
  await expect(page.locator("header")).toHaveCount(0);
  await expect(page.locator("aside")).toHaveCount(0);
  await expect(page.locator("nav")).toHaveCount(0);
  await expect(page.getByRole("link", { name: P21_EXIT })).toHaveAttribute(
    "href",
    "/organisations",
  );
}

test.describe("P-21 not found and no access", () => {
  let fixtures: OrganisationFixtures;
  let owner: E2eUser;
  let outsider: E2eUser;
  let suspended: E2eUser;
  let removed: E2eUser;
  let customer: E2eUser;
  let orgSlug: string;
  let postgres: pg.Client;

  test.beforeAll(async () => {
    fixtures = new OrganisationFixtures();
    await fixtures.start();
    const runId = fixtures.runId;

    owner = await fixtures.createUser("p21-owner", "P21 Owner");
    outsider = await fixtures.createUser("p21-outsider", "P21 Outsider");
    suspended = await fixtures.createUser("p21-suspended", "P21 Suspended");
    removed = await fixtures.createUser("p21-removed", "P21 Removed");
    customer = await fixtures.createUser("p21-customer", "P21 Customer");

    orgSlug = `e2e-${runId}-p21`;
    await fixtures.seedOrganization({
      name: `E2E ${runId} P21`,
      slug: orgSlug,
      members: [
        { userId: owner.id, role: "owner" },
        { userId: suspended.id, role: "agent", status: "suspended" },
        { userId: removed.id, role: "agent", status: "removed" },
        { userId: customer.id, role: "customer" },
      ],
    });

    postgres = new pg.Client({
      connectionString: process.env.DIRECT_DATABASE_URL,
    });
    await postgres.connect();
  });

  test.afterAll(async () => {
    await postgres?.end();
    await fixtures?.cleanup();
  });

  test("an unknown route renders the bare root P-21 surface", async ({
    page,
  }) => {
    const response = await page.goto("/__nope__");
    await expectP21Surface(page, response?.status() ?? 0);

    // P-21 has no sign-in control, so the shared shell's skip link must not
    // claim to skip to one.
    const skip = page.getByRole("link", { name: "Skip to content" });
    await expect(skip).toHaveAttribute("href", "#auth-card");

    await expectNoBlockingAxe(page);

    // Keyboard reaches the exit; signed out, the safe destination lands on P-01.
    const exit = page.getByRole("link", { name: P21_EXIT });
    await exit.focus();
    await expect(exit).toBeFocused();
    await page.keyboard.press("Enter");
    await page.waitForURL("**/login");
  });

  test("an unknown organisation slug is the same surface", async ({
    page,
    request,
  }) => {
    await fixtures.signIn(request, page.context(), outsider);
    const response = await page.goto(
      `/o/e2e-unknown-${fixtures.runId}/tickets`,
    );
    await expectP21Surface(page, response?.status() ?? 0);
  });

  test("a person with no membership is the same surface", async ({
    page,
    request,
  }) => {
    await fixtures.signIn(request, page.context(), outsider);
    const response = await page.goto(`/o/${orgSlug}/tickets`);
    await expectP21Surface(page, response?.status() ?? 0);
  });

  test("a suspended membership is the same surface, never role denied", async ({
    page,
    request,
  }) => {
    await fixtures.signIn(request, page.context(), suspended);
    const response = await page.goto(`/o/${orgSlug}/tickets`);
    await expectP21Surface(page, response?.status() ?? 0);
    await expect(
      page.getByRole("heading", { name: /access denied/i }),
    ).toHaveCount(0);
  });

  test("a removed membership is the same surface, never role denied", async ({
    page,
    request,
  }) => {
    await fixtures.signIn(request, page.context(), removed);
    const response = await page.goto(`/o/${orgSlug}/tickets`);
    await expectP21Surface(page, response?.status() ?? 0);
    await expect(
      page.getByRole("heading", { name: /access denied/i }),
    ).toHaveCount(0);
  });

  test("a customer membership in S-00 is P-21, not a staff shell", async ({
    page,
    request,
  }) => {
    await fixtures.signIn(request, page.context(), customer);
    const response = await page.goto(`/o/${orgSlug}/tickets`);
    await expectP21Surface(page, response?.status() ?? 0);
  });

  test("1440 and 390 keep the 480/358 surface with 16px phone gutters", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto("/__nope__");

    const surface = page.locator('[data-size="page"]');
    const desktop = await surface.boundingBox();
    expect(desktop).not.toBeNull();
    expect(Math.round(desktop!.width)).toBe(480);
    expect(Math.round(desktop!.x + desktop!.width / 2)).toBe(720);

    const heading = page.getByRole("heading", { level: 1, name: P21_HEADING });
    const typography = await heading.evaluate((element) => {
      const style = getComputedStyle(element);
      return {
        fontSize: style.fontSize,
        lineHeight: style.lineHeight,
        fontWeight: style.fontWeight,
      };
    });
    expect(typography).toEqual({
      fontSize: "34px",
      lineHeight: "44px",
      fontWeight: "600",
    });

    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto("/__nope__");

    const phone = await surface.boundingBox();
    expect(phone).not.toBeNull();
    expect(Math.round(phone!.width)).toBe(358);
    expect(Math.round(phone!.x)).toBe(16);
    expect(Math.round(phone!.x + phone!.width)).toBe(374);
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth),
    ).toBe(390);
    await expectNoBlockingAxe(page);
  });

  test("P-22 session expiry keeps the organisation draft and offers sign-in", async ({
    page,
    request,
    context,
  }) => {
    const slug = `e2e-${fixtures.runId}-expired`;
    const name = `E2E ${fixtures.runId} Expired`;

    await fixtures.signIn(request, context, outsider);
    await page.goto("/organisations");

    await page.getByRole("button", { name: "Create organisation" }).click();
    const dialog = page.getByRole("dialog", { name: "Create organisation" });
    await expect(dialog).toBeVisible();
    await dialog.getByLabel("Organisation name").fill(name);
    await dialog.getByLabel("Web address").fill(slug);

    // The session disappears between opening the dialog and submitting it.
    await context.clearCookies();
    await dialog.getByRole("button", { name: "Create organisation" }).click();

    await expect(dialog.getByText("Your session expired.")).toBeVisible();
    await expect(dialog.getByLabel("Organisation name")).toHaveValue(name);
    await expect(dialog.getByLabel("Web address")).toHaveValue(slug);
    await expect(dialog.getByLabel("Organisation name")).toHaveAttribute(
      "readonly",
      "",
    );
    await expect(dialog.getByLabel("Web address")).toHaveAttribute(
      "readonly",
      "",
    );

    const signIn = dialog.getByRole("link", { name: "Sign in again" });
    await expect(signIn).toHaveAttribute(
      "href",
      "/login?reason=session-expired&next=%2Forganisations",
    );

    // The expired action created nothing.
    const created = await postgres.query(
      "select id from public.organizations where slug = $1",
      [slug],
    );
    expect(created.rowCount).toBe(0);
    await expectNoBlockingAxe(page);
  });

  test("the root crash boundary retries and never wears P-22 copy", () => {
    let retries = 0;
    const retry = () => {
      retries += 1;
    };
    const boundary = AppError({ error: new Error("boom"), retry });
    const html = renderToStaticMarkup(boundary);

    expect(html).toContain("Something went wrong");
    expect(html).toContain("Try again");
    expect(html).not.toMatch(/session|draft|preserv|saved|queue/i);

    // Walk the returned element tree for the retry control: rendering to a
    // string drops event handlers, so the props are the contract under test.
    function findRetryHandler(node: unknown): (() => void) | undefined {
      if (Array.isArray(node)) {
        for (const child of node) {
          const handler = findRetryHandler(child);
          if (handler) return handler;
        }
        return undefined;
      }
      if (!isValidElement(node)) {
        return undefined;
      }
      const props = node.props as Record<string, unknown>;
      if (typeof props.onClick === "function") {
        return props.onClick as () => void;
      }
      for (const value of Object.values(props)) {
        const handler = findRetryHandler(value);
        if (handler) return handler;
      }
      return undefined;
    }

    const handler = findRetryHandler(boundary);
    expect(typeof handler).toBe("function");
    handler?.();
    expect(retries).toBe(1);
  });
});
