import type { Page } from "@playwright/test";
import { selectFiles } from "@/tests/support/attachment-ui";
import { expectNoBlockingAxe } from "@/tests/support/axe";
import { settle } from "@/tests/support/geometry";
import { expect, test, type E2eUser, type Run } from "@/tests/support/run";

// The automated half of PRD §11 / WCAG 2.2 AA: the five core flows, each state
// scanned at 1440 and 390 through the one severity gate in support/axe.ts.
async function scan(page: Page) {
  await settle(page);
  await expectNoBlockingAxe(page);
}

async function scanAt(
  page: Page,
  width: 1440 | 390,
  state: () => Promise<void>,
) {
  await page.setViewportSize({
    width,
    height: width === 1440 ? 900 : 844,
  });
  await state();
  await scan(page);
}

async function readInLight(page: Page, url: string) {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.addInitScript(() => {
    if (location.protocol === "http:" || location.protocol === "https:") {
      localStorage.setItem("theme", "light");
    }
  });
  await page.goto(url);
  await expect(page.locator("html")).toHaveClass(/light/);
  await scan(page);
}

type SeededOrg = {
  slug: string;
  organizationId: string;
};

async function seedOrg(
  run: Run,
  key: string,
  members: Array<{
    user: E2eUser;
    role: "owner" | "admin" | "agent" | "customer";
  }>,
): Promise<SeededOrg> {
  const slug = `e2e-${run.id}-${key}`;
  const organizationId = await run.seedOrganization({
    name: `E2E ${run.id} ${key}`,
    slug,
    members: members.map((member) => ({
      userId: member.user.id,
      role: member.role,
    })),
  });
  return { slug, organizationId };
}

test.describe("S-12 accessibility gate", () => {
  test("sign-in flow: idle, session-expired and provider-error notices", async ({
    page,
  }) => {
    test.setTimeout(60_000);
    for (const width of [1440, 390] as const) {
      await scanAt(page, width, async () => {
        await page.goto("/login");
        await expect(
          page.getByRole("heading", { level: 1, name: "Sign in" }),
        ).toBeVisible();
      });
      await scanAt(page, width, async () => {
        await page.goto("/login?reason=session-expired");
        await expect(page.getByText("Your session expired.")).toBeVisible();
      });
      await scanAt(page, width, async () => {
        await page.goto("/login?reason=provider-error");
        await expect(
          page.getByText("Google could not complete the sign-in."),
        ).toBeVisible();
      });
    }
    await readInLight(page, "/login");
  });

  test("ticket list and filters flow: P-08 populated, filtered, no matches, sheet, drawer, P-09", async ({
    page,
    request,
    run,
  }) => {
    test.setTimeout(90_000);
    const owner = await run.createUser("a11y-list-owner", "Quinn Owner");
    const customer = await run.createUser(
      "a11y-list-customer",
      "Cara Customer",
    );
    const { slug, organizationId } = await seedOrg(run, "a11y-list", [
      { user: owner, role: "owner" },
      { user: customer, role: "customer" },
    ]);

    for (let number = 1; number <= 3; number += 1) {
      await run.seedTicket({
        organizationId,
        number,
        customerUserId: customer.id,
        subject: `Scanned request ${number}`,
        status: number === 1 ? "open" : "in_progress",
        priority: number === 2 ? "high" : "normal",
        assigneeUserId: number === 1 ? owner.id : undefined,
      });
    }

    await run.signIn(request, page.context(), owner);

    for (const width of [1440, 390] as const) {
      await scanAt(page, width, async () => {
        await page.goto(`/o/${slug}/tickets`);
        await expect(
          page.getByRole("heading", { level: 1, name: "Queue" }),
        ).toBeVisible();
      });
      await scanAt(page, width, async () => {
        await page.goto(`/o/${slug}/tickets?status=open`);
        await expect(
          page.getByRole("heading", { level: 1, name: "Queue" }),
        ).toBeVisible();
      });
      await scanAt(page, width, async () => {
        await page.goto(`/o/${slug}/tickets?q=zzz`);
        await expect(
          page.getByText("No tickets match these filters"),
        ).toBeVisible();
      });
    }

    // The phone filter sheet and the navigation drawer are their own surfaces.
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(`/o/${slug}/tickets`);
    await page.getByRole("button", { name: "Filters" }).click();
    await expect(page.getByRole("dialog", { name: "Filters" })).toBeVisible();
    await scan(page);
    await page.keyboard.press("Escape");

    await page.getByRole("button", { name: "Open navigation" }).click();
    await expect(
      page.getByRole("dialog", { name: "Navigation" }),
    ).toBeVisible();
    await scan(page);
    await page.keyboard.press("Escape");

    // P-09 is the customer surface on the same route.
    await run.signIn(request, page.context(), customer);
    for (const width of [1440, 390] as const) {
      await scanAt(page, width, async () => {
        await page.goto(`/o/${slug}/tickets`);
        await expect(
          page.getByRole("heading", { level: 1, name: "Your requests" }),
        ).toBeVisible();
      });
    }

    // Light readings for the staff list and the organisation landing.
    await run.signIn(request, page.context(), owner);
    await readInLight(page, `/o/${slug}/tickets`);
    await readInLight(page, `/o/${slug}`);
    await expect(
      page.getByRole("heading", { level: 1, name: "Dashboard" }),
    ).toBeVisible();
  });

  test("create ticket flow: validation summary, filled form and a rejected attachment", async ({
    page,
    request,
    run,
  }) => {
    test.setTimeout(60_000);
    const owner = await run.createUser("a11y-create-owner", "Olive Owner");
    const customer = await run.createUser(
      "a11y-create-customer",
      "Cleo Customer",
    );
    const { slug } = await seedOrg(run, "a11y-create", [
      { user: owner, role: "owner" },
      { user: customer, role: "customer" },
    ]);
    await run.signIn(request, page.context(), customer);

    for (const width of [1440, 390] as const) {
      await scanAt(page, width, async () => {
        await page.goto(`/o/${slug}/tickets/new`);
        await page.getByRole("button", { name: "Submit request" }).click();
        await expect(page.locator("#ticket-error-summary")).toBeFocused();
      });
    }

    for (const width of [1440, 390] as const) {
      await scanAt(page, width, async () => {
        await page.goto(`/o/${slug}/tickets/new`);
        await page.getByLabel("Subject (required)").fill("Cannot export");
        await page
          .getByLabel("Description (required)")
          .fill("The export button does nothing.");
      });
    }

    for (const width of [1440, 390] as const) {
      await scanAt(page, width, async () => {
        await page.goto(`/o/${slug}/tickets/new`);
        await selectFiles(page.getByLabel("Choose files"), [
          {
            name: "malware.exe",
            mimeType: "application/octet-stream",
            buffer: Buffer.from("MZ"),
          },
        ]);
        await expect(
          page
            .getByText(
              "This file type is not supported. Use PNG, JPEG, WebP, GIF, PDF, TXT, CSV or MD.",
            )
            .first(),
        ).toBeVisible();
      });
    }
  });

  test("ticket thread and reply flow: P-10 thread, composer, validation, P-11 resolved and closed", async ({
    page,
    request,
    run,
  }) => {
    test.setTimeout(90_000);
    const owner = await run.createUser("a11y-thread-owner", "Toni Owner");
    const agent = await run.createUser("a11y-thread-agent", "Ari Agent");
    const customer = await run.createUser(
      "a11y-thread-customer",
      "Cora Customer",
    );
    const { slug, organizationId } = await seedOrg(run, "a11y-thread", [
      { user: owner, role: "owner" },
      { user: agent, role: "agent" },
      { user: customer, role: "customer" },
    ]);

    const openTicket = await run.seedTicket({
      organizationId,
      number: 1,
      customerUserId: customer.id,
      subject: "Export is broken",
      status: "open",
    });
    await run.seedMessage({
      ticketId: openTicket,
      authorUserId: customer.id,
      visibility: "public",
      body: "The export button does nothing.",
    });
    await run.seedMessage({
      ticketId: openTicket,
      authorUserId: owner.id,
      visibility: "internal",
      body: "Triage: the export worker is stuck.",
    });
    await run.seedTicket({
      organizationId,
      number: 2,
      customerUserId: customer.id,
      subject: "Invoice copy",
      status: "resolved",
    });
    await run.seedTicket({
      organizationId,
      number: 3,
      customerUserId: customer.id,
      subject: "Old request",
      status: "closed",
    });

    await run.signIn(request, page.context(), agent);

    for (const width of [1440, 390] as const) {
      await scanAt(page, width, async () => {
        await page.goto(`/o/${slug}/tickets/1`);
        await expect(
          page.locator('[data-message-entry][data-visibility="internal"]'),
        ).toBeVisible();
        await expect(page.locator("#reply-body-public")).toBeVisible();
      });
      await scanAt(page, width, async () => {
        await page.getByRole("tab", { name: "Internal note" }).click();
        await expect(page.locator("#reply-body-internal")).toBeVisible();
      });
      await scanAt(page, width, async () => {
        await page.getByRole("tab", { name: "Reply" }).click();
        await page.getByRole("button", { name: "Send reply" }).click();
        await expect(page.getByText("Enter a reply.").first()).toBeVisible();
      });
    }

    await run.signIn(request, page.context(), customer);
    for (const width of [1440, 390] as const) {
      await scanAt(page, width, async () => {
        await page.goto(`/o/${slug}/tickets/2`);
        await expect(
          page.getByText(/Sending a reply reopens this request\./),
        ).toBeVisible();
      });
      await scanAt(page, width, async () => {
        await page.goto(`/o/${slug}/tickets/3`);
        await expect(page.getByText(/This request is closed\./)).toBeVisible();
      });
    }
  });

  test("member and invite management flow: P-13 owner and agent, row menu, alertdialog, P-14 create and revoke", async ({
    page,
    request,
    run,
  }) => {
    test.setTimeout(90_000);
    const owner = await run.createUser("a11y-members-owner", "Zoe Owner");
    const agent = await run.createUser("a11y-members-agent", "Bo Agent");
    const customer = await run.createUser(
      "a11y-members-customer",
      "Cal Customer",
    );
    const { slug, organizationId } = await seedOrg(run, "a11y-members", [
      { user: owner, role: "owner" },
      { user: agent, role: "agent" },
      { user: customer, role: "customer" },
    ]);
    const pendingEmail = `a11y.pending@example.test`;
    await run.seedInvitation({
      organizationId,
      email: pendingEmail,
      role: "customer",
      invitedBy: owner.id,
    });

    await run.signIn(request, page.context(), owner);

    for (const width of [1440, 390] as const) {
      await scanAt(page, width, async () => {
        await page.goto(`/o/${slug}/members`);
        await expect(
          page.getByRole("heading", { level: 1, name: "Members" }),
        ).toBeVisible();
      });
    }

    await run.signIn(request, page.context(), agent);
    for (const width of [1440, 390] as const) {
      await scanAt(page, width, async () => {
        await page.goto(`/o/${slug}/members`);
        await expect(
          page.getByRole("heading", { level: 1, name: "Members" }),
        ).toBeVisible();
      });
    }

    await run.signIn(request, page.context(), owner);
    for (const width of [1440, 390] as const) {
      await scanAt(page, width, async () => {
        await page.goto(`/o/${slug}/members`);
        await page
          .getByRole("button", { name: "Actions for Bo Agent" })
          .click();
        await expect(
          page.getByRole("dialog", { name: "Actions for Bo Agent" }),
        ).toBeVisible();
      });
      await page.keyboard.press("Escape");
    }

    for (const width of [1440, 390] as const) {
      await scanAt(page, width, async () => {
        await page.goto(`/o/${slug}/members`);
        await page
          .getByRole("button", { name: "Actions for Bo Agent" })
          .click();
        await page.getByRole("button", { name: "Suspend member" }).click();
        await expect(
          page.getByRole("alertdialog", { name: "Suspend Bo Agent?" }),
        ).toBeVisible();
      });
      await page.keyboard.press("Escape");
    }

    for (const width of [1440, 390] as const) {
      await scanAt(page, width, async () => {
        await page.goto(`/o/${slug}/invitations`);
        await expect(
          page.getByRole("heading", { level: 1, name: "Invitations" }),
        ).toBeVisible();
        await expect(page.getByLabel("Email address")).toBeVisible();
      });
    }

    for (const width of [1440, 390] as const) {
      await scanAt(page, width, async () => {
        await page.goto(`/o/${slug}/invitations`);
        await page
          .getByRole("button", { name: `Actions for ${pendingEmail}` })
          .click();
        await page.getByRole("button", { name: "Revoke" }).click();
        await expect(
          page.getByRole("alertdialog", { name: /Revoke .*invitation\?/ }),
        ).toBeVisible();
      });
      await page.keyboard.press("Escape");
    }

    for (const width of [1440, 390] as const) {
      await scanAt(page, width, async () => {
        await page.goto(`/o/${slug}/members?q=zzz`);
        await expect(page.getByText("No members match")).toBeVisible();
      });
    }

    await readInLight(page, `/o/${slug}/members`);
  });
});
