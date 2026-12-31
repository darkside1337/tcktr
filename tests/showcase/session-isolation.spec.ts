import type { BrowserContext } from "@playwright/test";
import {
  activeAssignment,
  DEMO_COOKIE,
  demoOriginHeaders,
  LOBBY,
  LOBBY_PATH,
  missionSlugFromPath,
  startShowcase,
  test,
  expect,
} from "@/tests/support/showcase";
import { SHOWCASE_BASE_URL } from "@/tests/support/showcase-harness";
import {
  hasAnyCookie,
  readSessionCookie,
  showcaseLegacyCookieBase,
  ShowcaseRealFixture,
  type ShowcaseRealUser,
  type ShowcaseSeededOrg,
} from "@/tests/support/showcase-auth";
import { DEMO_AUTH_COOKIE, REAL_AUTH_COOKIE } from "@/lib/auth/cookies";

type StoredCookie = Awaited<ReturnType<BrowserContext["cookies"]>>[number];

function isCookieForBase(name: string, base: string): boolean {
  return (
    name === base || name.startsWith(`${base}.`) || name.startsWith(`${base}-`)
  );
}

async function replaceCookies(
  context: BrowserContext,
  cookies: readonly StoredCookie[],
): Promise<void> {
  await context.clearCookies();
  await context.addCookies(
    cookies.map((cookie) => ({
      name: cookie.name,
      value: cookie.value,
      url: SHOWCASE_BASE_URL,
      httpOnly: cookie.httpOnly,
      secure: cookie.secure,
      sameSite: cookie.sameSite,
    })),
  );
}

function cookieValue(
  cookies: readonly StoredCookie[],
  name: string,
): string | undefined {
  return cookies.find((cookie) => cookie.name === name)?.value;
}

function remapCookies(
  cookies: readonly StoredCookie[],
  fromBase: string,
  toBase: string,
): StoredCookie[] {
  return cookies
    .filter((cookie) => isCookieForBase(cookie.name, fromBase))
    .map((cookie) => ({
      ...cookie,
      name: `${toBase}${cookie.name.slice(fromBase.length)}`,
    }));
}

function withoutBase(
  cookies: readonly StoredCookie[],
  base: string,
): StoredCookie[] {
  return cookies.filter((cookie) => !isCookieForBase(cookie.name, base));
}

async function startDemoViaRequest(context: BrowserContext): Promise<string> {
  const response = await context.request.post("/demo/api/start", {
    headers: demoOriginHeaders(),
    maxRedirects: 0,
    failOnStatusCode: false,
  });
  expect([302, 303, 307]).toContain(response.status());
  const location = new URL(response.headers().location ?? "", SHOWCASE_BASE_URL)
    .pathname;
  const slug = missionSlugFromPath(location);
  expect(
    slug,
    `start redirects to a mission path (${location})`,
  ).not.toBeNull();
  return slug!;
}

async function setupRealFixture(
  fixture: ShowcaseRealFixture,
): Promise<{ user: ShowcaseRealUser; org: ShowcaseSeededOrg }> {
  await fixture.start();
  const user = await fixture.createUser("owner", "Real Owner");
  const org = await fixture.seedOrganization({
    name: `E2E Real ${fixture.id}`,
    slug: `showcase-${fixture.id}-real`,
    ownerId: user.id,
  });
  return { user, org };
}

test.describe("showcase session isolation", () => {
  test("single context: real sign-in, demo start, persona switch, exit keeps the real session", async ({
    page,
  }) => {
    test.setTimeout(180_000);
    const fixture = new ShowcaseRealFixture();
    try {
      const { user, org } = await setupRealFixture(fixture);
      await fixture.signIn(page.context(), user);

      const initialCookies = await page.context().cookies();
      const realCookie = readSessionCookie(initialCookies, REAL_AUTH_COOKIE);
      expect(realCookie?.subject).toBe(user.id);
      expect(hasAnyCookie(initialCookies, DEMO_AUTH_COOKIE)).toBe(false);

      await page.goto(`/o/${org.slug}/members`);
      await expect(
        page.getByRole("heading", { level: 1, name: "Members" }),
      ).toBeVisible();
      await expect(page.locator("[data-member-row]")).toContainText(
        "Real Owner",
      );

      // Start the demo from the explicit /demo lobby so the real session can
      // stay signed in on the same browser context.
      await page.goto("/demo");
      await expect(
        page.getByRole("heading", { level: 1, name: LOBBY.title }),
      ).toBeVisible();
      await page.getByRole("button", { name: LOBBY.cta, exact: true }).click();
      await page.waitForURL(
        (url) => missionSlugFromPath(url.pathname) !== null,
      );
      const demoSlug = missionSlugFromPath(new URL(page.url()).pathname)!;

      const bothCookies = await page.context().cookies();
      const realDuringDemo = readSessionCookie(bothCookies, REAL_AUTH_COOKIE);
      const demoCookie = readSessionCookie(bothCookies, DEMO_AUTH_COOKIE);
      expect(realDuringDemo?.value).toBe(realCookie?.value);
      expect(realDuringDemo?.subject).toBe(user.id);
      expect(demoCookie?.subject).toBeTruthy();
      expect(demoCookie?.subject).not.toBe(user.id);
      expect(cookieValue(bothCookies, DEMO_COOKIE)).toBeTruthy();

      // Real route still works while the demo cookie is active.
      await page.goto(`/o/${org.slug}/members`);
      await expect(
        page.getByRole("heading", { level: 1, name: "Members" }),
      ).toBeVisible();

      // Demo notification counts for a foreign (real) organisation are rejected.
      const foreignCounts = await page
        .context()
        .request.get(
          `/demo/api/notifications?resource=counts&organizationId=${org.id}`,
        );
      expect(foreignCounts.status()).toBe(403);

      // Switch persona in the demo; the real cookie must remain untouched.
      await page.goto(`/demo/o/${demoSlug}`);
      await page
        .getByRole("button", { name: "Switch to Jordan Blake, agent" })
        .click();
      await page.waitForURL((url) => url.pathname === `/demo/o/${demoSlug}`);
      const afterSwitch = await page.context().cookies();
      const realAfterSwitch = readSessionCookie(afterSwitch, REAL_AUTH_COOKIE);
      const demoAfterSwitch = readSessionCookie(afterSwitch, DEMO_AUTH_COOKIE);
      expect(realAfterSwitch?.value).toBe(realCookie?.value);
      expect(realAfterSwitch?.subject).toBe(user.id);
      expect(demoAfterSwitch?.subject).toBeTruthy();
      expect(demoAfterSwitch?.subject).not.toBe(user.id);
      expect(demoAfterSwitch?.subject).not.toBe(demoCookie?.subject);

      await page.goto(`/o/${org.slug}/members`);
      await expect(
        page.getByRole("heading", { level: 1, name: "Members" }),
      ).toBeVisible();

      // Demo member list is read-only for the owner persona (no action menu).
      await page.goto(`/demo/o/${demoSlug}/members`);
      await expect(
        page.getByRole("heading", { level: 1, name: "Members" }),
      ).toBeVisible();
      await expect(
        page.getByRole("button", { name: /^Actions for / }),
      ).toHaveCount(0);
      await expect(
        page.getByRole("button", { name: "Suspend member", exact: true }),
      ).toHaveCount(0);

      // Exit only the demo; the real session survives.
      await page.goto(`/demo/o/${demoSlug}`);
      await page
        .getByRole("button", { name: "Exit demo", exact: true })
        .click();
      const dialog = page.getByRole("alertdialog");
      await expect(dialog).toBeVisible();
      await dialog.getByRole("button", { name: /Exit/ }).click();
      await page.waitForURL(
        (url) => !url.pathname.startsWith("/demo") && url.pathname !== "/",
      );
      const afterExit = await page.context().cookies();
      expect(hasAnyCookie(afterExit, DEMO_AUTH_COOKIE)).toBe(false);
      expect(cookieValue(afterExit, DEMO_COOKIE)).toBeUndefined();
      expect(cookieValue(afterExit, "tcktr_demo_tour")).toBeUndefined();
      const realAfterExit = readSessionCookie(afterExit, REAL_AUTH_COOKIE);
      expect(realAfterExit?.subject).toBe(user.id);
      expect(realAfterExit?.value).toBe(realCookie?.value);

      await page.goto(`/o/${org.slug}/members`);
      await expect(
        page.getByRole("heading", { level: 1, name: "Members" }),
      ).toBeVisible();
      await expect(page.locator("[data-member-row]")).toContainText(
        "Real Owner",
      );
    } finally {
      await fixture.cleanup();
    }
  });

  test("demo-only cookie is a visitor on / and rejected by real routes, APIs and /auth/callback", async ({
    browser,
  }) => {
    test.setTimeout(120_000);
    const context = await browser.newContext({ baseURL: SHOWCASE_BASE_URL });
    try {
      await startDemoViaRequest(context);
      const cookies = await context.cookies();
      expect(
        readSessionCookie(cookies, DEMO_AUTH_COOKIE)?.subject,
      ).toBeTruthy();
      expect(hasAnyCookie(cookies, REAL_AUTH_COOKIE)).toBe(false);

      const page = await context.newPage();
      await page.goto(LOBBY_PATH);
      await expect(
        page.getByRole("heading", { level: 1, name: LOBBY.title }),
      ).toBeVisible();
      expect(new URL(page.url()).pathname).toBe(LOBBY_PATH);

      await page.goto("/organisations");
      await expect(page).toHaveURL(/\/login/);
      await expect(
        page.getByRole("heading", { level: 1, name: "Sign in" }),
      ).toBeVisible();

      const api = await context.request.get("/api/notifications");
      expect(api.status()).toBe(401);

      await page.goto("/auth/callback");
      await expect(page).toHaveURL(/\/login\?reason=provider-error/);
      const afterCallback = await context.cookies();
      expect(hasAnyCookie(afterCallback, REAL_AUTH_COOKIE)).toBe(false);

      await page.goto("/organisations");
      await expect(page).toHaveURL(/\/login/);
    } finally {
      await context.request
        .post("/demo/api/exit", {
          headers: demoOriginHeaders(),
          maxRedirects: 0,
          failOnStatusCode: false,
        })
        .catch(() => {});
      await context.close();
    }
  });

  test("real-only cookie is not demo auth; real+stale demo keeps real routes working", async ({
    page,
    browser,
  }) => {
    test.setTimeout(150_000);
    const fixture = new ShowcaseRealFixture();
    const realOnlyContext = await browser.newContext({
      baseURL: SHOWCASE_BASE_URL,
    });
    try {
      const { user, org } = await setupRealFixture(fixture);
      await fixture.signIn(realOnlyContext, user);
      const realOnlyPage = await realOnlyContext.newPage();
      await realOnlyPage.goto("/demo/o/harbour-supply");
      await expect(realOnlyPage).toHaveURL(/\/demo$/);
      const realOnlyDemoApi = await realOnlyContext.request.get(
        "/demo/api/notifications",
      );
      expect(realOnlyDemoApi.status()).toBe(401);

      await fixture.signIn(page.context(), user);
      const demoSlug = await startDemoViaRequest(page.context());
      const cookies = await page.context().cookies();
      const real = readSessionCookie(cookies, REAL_AUTH_COOKIE);
      const demo = readSessionCookie(cookies, DEMO_AUTH_COOKIE);
      expect(real?.subject).toBe(user.id);
      expect(demo?.subject).not.toBe(user.id);

      // Active demo + real: real route works.
      await page.goto(`/o/${org.slug}/members`);
      await expect(
        page.getByRole("heading", { level: 1, name: "Members" }),
      ).toBeVisible();

      // Replace the demo auth cookie with a stale value; real route still works.
      const stale = withoutBase(
        await page.context().cookies(),
        DEMO_AUTH_COOKIE,
      );
      await replaceCookies(page.context(), [
        ...stale,
        {
          name: DEMO_AUTH_COOKIE,
          value: "stale-demo-cookie",
          domain: "localhost",
          path: "/",
          expires: -1,
          httpOnly: false,
          secure: false,
          sameSite: "Lax",
        },
      ]);
      expect(demoSlug).toBeTruthy();
      await page.goto(`/o/${org.slug}/members`);
      await expect(
        page.getByRole("heading", { level: 1, name: "Members" }),
      ).toBeVisible();
      expect(
        readSessionCookie(await page.context().cookies(), REAL_AUTH_COOKIE)
          ?.subject,
      ).toBe(user.id);
    } finally {
      await realOnlyContext.close();
      await fixture.cleanup();
    }
  });

  test("legacy default real cookie migrates once and sign-out clears both namespaces", async ({
    page,
  }) => {
    test.setTimeout(150_000);
    const fixture = new ShowcaseRealFixture();
    try {
      const { user, org } = await setupRealFixture(fixture);
      await fixture.signIn(page.context(), user);
      const legacyBase = showcaseLegacyCookieBase();
      const cookies = await page.context().cookies();
      const legacyCookies = remapCookies(cookies, REAL_AUTH_COOKIE, legacyBase);
      expect(legacyCookies.length).toBeGreaterThan(0);
      await replaceCookies(page.context(), [
        ...withoutBase(cookies, REAL_AUTH_COOKIE),
        ...legacyCookies,
      ]);

      await page.goto(`/o/${org.slug}/members`);
      await expect(
        page.getByRole("heading", { level: 1, name: "Members" }),
      ).toBeVisible();
      const migrated = await page.context().cookies();
      expect(hasAnyCookie(migrated, legacyBase)).toBe(false);
      const namedReal = readSessionCookie(migrated, REAL_AUTH_COOKIE);
      expect(namedReal?.subject).toBe(user.id);

      // Sign out from the real account page; both named and legacy names clear.
      await page.goto("/account");
      await page.getByRole("button", { name: "Sign out" }).click();
      await page.waitForURL("**/login");
      const signedOut = await page.context().cookies();
      expect(hasAnyCookie(signedOut, REAL_AUTH_COOKIE)).toBe(false);
      expect(hasAnyCookie(signedOut, legacyBase)).toBe(false);

      await page.goto(`/o/${org.slug}/members`);
      await expect(page).toHaveURL(/\/login/);
    } finally {
      await fixture.cleanup();
    }
  });

  test("legacy default demo cookie cleanup preserves a co-existing real session", async ({
    page,
  }) => {
    test.setTimeout(150_000);
    const fixture = new ShowcaseRealFixture();
    try {
      const { user, org } = await setupRealFixture(fixture);
      await fixture.signIn(page.context(), user);
      await startDemoViaRequest(page.context());
      const legacyBase = showcaseLegacyCookieBase();
      const cookies = await page.context().cookies();
      const legacyDemo = remapCookies(cookies, DEMO_AUTH_COOKIE, legacyBase);
      expect(legacyDemo.length).toBeGreaterThan(0);
      await replaceCookies(page.context(), [...cookies, ...legacyDemo]);

      await page.goto(`/o/${org.slug}/members`);
      await expect(
        page.getByRole("heading", { level: 1, name: "Members" }),
      ).toBeVisible();
      const after = await page.context().cookies();
      expect(hasAnyCookie(after, legacyBase)).toBe(false);
      expect(readSessionCookie(after, REAL_AUTH_COOKIE)?.subject).toBe(user.id);
      expect(cookieValue(after, DEMO_COOKIE)).toBeTruthy();
    } finally {
      await fixture.cleanup();
    }
  });

  test("legacy registry-mapped unmarked identity is denied on real and demo routes", async ({
    page,
  }) => {
    test.setTimeout(150_000);
    const fixture = new ShowcaseRealFixture();
    try {
      await fixture.start();
      const legacy = await fixture.createUser("legacy", "Legacy Mapped");
      const demoSlug = await startDemoViaRequest(page.context());
      const assignment = await fixture.pg.query<{
        id: string;
        customer_user_id: string | null;
      }>(
        `select a.id, a.customer_user_id
           from private.demo_assignments a
           join public.organizations o on o.id = a.organization_id
          where o.slug = $1 and a.state = 'active'
          order by a.created_at desc limit 1`,
        [demoSlug],
      );
      const row = assignment.rows[0];
      expect(row).toBeTruthy();
      const originalCustomer = row!.customer_user_id;
      try {
        await fixture.pg.query(
          "update private.demo_assignments set customer_user_id = $2 where id = $1",
          [row!.id, legacy.id],
        );
        await fixture.signIn(page.context(), legacy);
        const cookies = await page.context().cookies();
        const legacyRealCookie = readSessionCookie(cookies, REAL_AUTH_COOKIE);
        expect(legacyRealCookie?.subject).toBe(legacy.id);

        await page.goto("/organisations");
        await expect(page).toHaveURL(/\/login/);
        const api = await page.context().request.get("/api/notifications");
        expect(api.status()).toBe(401);

        // Present the same legacy JWT under the demo cookie; the demo route
        // must reject it as an expired/inactive demo identity.
        const demoSessionValue = remapCookies(
          cookies,
          REAL_AUTH_COOKIE,
          DEMO_AUTH_COOKIE,
        );
        const next = [
          ...withoutBase(cookies, DEMO_AUTH_COOKIE),
          ...demoSessionValue,
        ];
        await replaceCookies(page.context(), next);
        await page.goto(`/demo/o/${demoSlug}`);
        await expect(page).toHaveURL(/\/demo\?demo=expired/);
        const after = await page.context().cookies();
        expect(hasAnyCookie(after, DEMO_AUTH_COOKIE)).toBe(false);
      } finally {
        await fixture.pg.query(
          "update private.demo_assignments set customer_user_id = $2 where id = $1",
          [row!.id, originalCustomer],
        );
      }
    } finally {
      await fixture.cleanup();
    }
  });

  test("stale tour cookie is cleared lazily without touching other demo cookies", async ({
    page,
  }) => {
    test.setTimeout(120_000);
    await startShowcase(page);
    const { missionPath } = activeAssignment(page);
    const demoSlug = missionSlugFromPath(missionPath)!;
    await page.context().addCookies([
      {
        name: "tcktr_demo_tour",
        value: "free:11111111-1111-4111-8111-111111111111",
        url: SHOWCASE_BASE_URL,
      },
    ]);
    await page.goto(`/demo/o/${demoSlug}`);
    await expect
      .poll(async () => {
        const cookies = await page.context().cookies();
        return cookieValue(cookies, "tcktr_demo_tour") ?? null;
      })
      .toBeNull();
    const cookies = await page.context().cookies();
    expect(cookieValue(cookies, DEMO_COOKIE)).toBeTruthy();
    expect(readSessionCookie(cookies, DEMO_AUTH_COOKIE)?.subject).toBeTruthy();
  });
});
