import { expectNoBlockingAxe } from "@/tests/support/axe";
import { createTestTranslator } from "@/tests/support/i18n";
import { expect, test, type E2eUser, type Run } from "@/tests/support/run";

const P21_HEADING = "This page does not exist";
const ATTACHMENT_LIMITS_WITH_TYPES_COPY = createTestTranslator()(
  "Attachments.field.limitsWithTypes",
);

test.describe("P-12 create and P-11 detail journey", () => {
  let run: Run;
  let owner: E2eUser;
  let customer: E2eUser;
  let otherCustomer: E2eUser;
  let orgSlug: string;
  let organizationId: string;

  test.beforeEach(async ({ run: fixture }) => {
    run = fixture;
    owner = await run.createUser("ticket-create-owner", "Ticket Owner");
    customer = await run.createUser(
      "ticket-create-customer",
      "Ticket Customer",
    );
    otherCustomer = await run.createUser(
      "ticket-create-other",
      "Ticket Other Customer",
    );

    orgSlug = `e2e-${run.id}-ticket-create`;
    organizationId = await run.seedOrganization({
      name: `E2E ${run.id} Ticket Create`,
      slug: orgSlug,
      members: [
        { userId: owner.id, role: "owner" },
        { userId: customer.id, role: "customer" },
        { userId: otherCustomer.id, role: "customer" },
      ],
    });
  });

  test("the customer creates two requests and every detail boundary holds", async ({
    page,
    request,
  }) => {
    await run.signIn(request, page.context(), customer);
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto(`/o/${orgSlug}/tickets`);

    // P-09 starts empty, with the live create links.
    await expect(
      page.getByRole("heading", { level: 1, name: "Your requests" }),
    ).toBeVisible();
    await expect(page.getByText("No requests yet")).toBeVisible();
    await expect(
      page.getByRole("link", { name: "Start a request" }),
    ).toHaveAttribute("href", `/o/${orgSlug}/tickets/new`);

    // P-12 is the whole form with the live attachment control.
    await page.getByRole("link", { name: "New request" }).click();
    await page.waitForURL(`**/o/${orgSlug}/tickets/new`);
    await expect(
      page.getByRole("heading", { level: 1, name: "New request" }),
    ).toBeVisible();
    await expect(
      page.getByText("Tell us what is happening and we will reply here."),
    ).toBeVisible();
    await expect(
      page.getByText(ATTACHMENT_LIMITS_WITH_TYPES_COPY),
    ).toBeVisible();
    const subject = page.getByLabel("Subject (required)");
    const description = page.getByLabel("Description (required)");
    await expect(subject).toBeVisible();
    await expect(description).toBeVisible();
    await expect(page.getByText("Attachments (optional)")).toBeVisible();
    const dropzone = page.locator("[data-attachment-dropzone]");
    await expect(dropzone).toBeVisible();
    await expect(dropzone).toContainText("Drop files here or choose files");
    await expect(dropzone).toContainText("Choose files");
    const addFiles = page.getByLabel("Choose files");
    await expect(addFiles).toBeAttached();
    await expect(addFiles).toBeEnabled();
    await expect(addFiles).toHaveAttribute("multiple", "");
    const accept = await addFiles.getAttribute("accept");
    expect(accept).toContain("image/png");
    expect(accept).toContain(".txt");
    expect(accept).toContain(".csv");
    expect(accept).toContain(".md");
    await expect(
      page.getByText("Adding files arrives in a later release."),
    ).toHaveCount(0);
    await expect(page.getByRole("link", { name: "Cancel" })).toHaveAttribute(
      "href",
      `/o/${orgSlug}/tickets`,
    );

    // An empty submit shows the focused dynamic summary and both field
    // errors; the summary links carry field names, not messages.
    await page.getByRole("button", { name: "Submit request" }).click();
    await expect(
      page.getByText("Check 2 fields before you submit."),
    ).toBeVisible();
    await expect(page.locator("#ticket-subject-error")).toBeVisible();
    await expect(page.locator("#ticket-subject-error")).toContainText(
      "Enter a subject.",
    );
    await expect(page.locator("#ticket-description-error")).toBeVisible();
    await expect(page.locator("#ticket-description-error")).toContainText(
      "Enter a description.",
    );
    await expect(
      page.getByRole("link", { name: "Subject", exact: true }),
    ).toHaveAttribute("href", "#ticket-subject");
    await expect(
      page.getByRole("link", { name: "Description", exact: true }),
    ).toHaveAttribute("href", "#ticket-description");
    await expect(subject).toHaveAttribute("aria-invalid", "true");
    await expect(description).toHaveAttribute("aria-invalid", "true");
    await expect(page.locator("#ticket-error-summary")).toBeFocused();

    const firstSubject = "Cannot export my report";
    const firstBody = "The export button does nothing.";
    await subject.fill(firstSubject);
    await description.fill(firstBody);
    await page.getByRole("button", { name: "Submit request" }).click();
    await page.waitForURL(`**/o/${orgSlug}/tickets/1`);

    // P-11 shows the head, the initial public message and the live composer.
    await expect(
      page.getByRole("heading", { level: 1, name: firstSubject }),
    ).toBeVisible();
    await expect(page.getByText("TCK-1", { exact: true })).toBeVisible();
    await expect(page.getByText("Open", { exact: true })).toBeVisible();
    await expect(page.locator("[data-message-entry]")).toContainText(firstBody);
    await expect(page.getByRole("textbox", { name: "Reply" })).toBeEnabled();
    await expect(page.getByRole("textbox", { name: "Reply" })).toHaveAttribute(
      "placeholder",
      "Write your message",
    );
    await expect(
      page.getByText("Up to 5 files, 10 MB each, 25 MB in total."),
    ).toBeVisible();
    await expect(page.locator("[data-request-composer]")).toBeVisible();
    await expect(
      page.getByText("Replying arrives in a later release."),
    ).toHaveCount(0);
    await expectNoBlockingAxe(page);

    // Reloading the detail does not duplicate the initial message.
    await page.reload();
    await expect(page.locator("[data-message-entry]")).toHaveCount(1);
    await expect(page.locator("[data-message-entry]")).toContainText(firstBody);

    // Back to the list, where the row itself opens the request. The head
    // link reads "My requests" now; scope to main so the customer shell's
    // own My requests navigation never collides with it.
    await page
      .locator("main")
      .getByRole("link", { name: "My requests", exact: true })
      .click();
    await page.waitForURL(`**/o/${orgSlug}/tickets`);
    const firstRow = page.locator("[data-request-row]", {
      hasText: firstSubject,
    });
    await expect(firstRow).toBeVisible();
    await expect(firstRow).toContainText("TCK-1");
    await expect(firstRow.getByRole("link")).toHaveAttribute(
      "href",
      `/o/${orgSlug}/tickets/1`,
    );

    // A second real create gets the next number.
    await page.getByRole("link", { name: "New request" }).click();
    await page.waitForURL(`**/o/${orgSlug}/tickets/new`);
    await page.getByLabel("Subject (required)").fill("Second request");
    await page
      .getByLabel("Description (required)")
      .fill("A second request body.");
    await page.getByRole("button", { name: "Submit request" }).click();
    await page.waitForURL(`**/o/${orgSlug}/tickets/2`);
    await expect(
      page.getByRole("heading", { level: 1, name: "Second request" }),
    ).toBeVisible();
    await expect(page.getByText("TCK-2", { exact: true })).toBeVisible();

    // Immediately after the two creates: one ticket, one public message and
    // one ticket.created per create, with the counter at 3.
    const counter = await run.pg.query<{ next_ticket_number: number }>(
      "select next_ticket_number from public.organizations where id = $1",
      [organizationId],
    );
    expect(counter.rows[0].next_ticket_number).toBe(3);
    const counts = await run.pg.query<{
      tickets: string;
      messages: string;
      created: string;
    }>(
      `select
         (select count(*) from public.tickets where organization_id = $1)::text as tickets,
         (select count(*) from public.messages m
            join public.tickets t on t.id = m.ticket_id
           where t.organization_id = $1)::text as messages,
         (select count(*) from public.audit_events
           where organization_id = $1 and event_type = 'ticket.created')::text as created`,
      [organizationId],
    );
    expect(counts.rows[0]).toEqual({
      tickets: "2",
      messages: "2",
      created: "2",
    });

    const ownTicket = await run.pg.query<{ id: string }>(
      "select id from public.tickets where organization_id = $1 and number = 1",
      [organizationId],
    );

    // An internal note on the customer's own ticket must never reach P-11.
    await run.seedMessage({
      ticketId: ownTicket.rows[0].id,
      authorUserId: owner.id,
      visibility: "internal",
      body: "Internal triage note that must not leak",
    });
    await page.goto(`/o/${orgSlug}/tickets/1`);
    await expect(
      page.getByText("Internal triage note that must not leak"),
    ).toHaveCount(0);

    // Another customer's ticket is P-21 for this customer.
    await run.seedTicket({
      organizationId,
      number: 3,
      customerUserId: otherCustomer.id,
      subject: "Another customer's request",
    });
    // loading.tsx streams the shell, so a mid-stream notFound() is a soft 404
    // (Next 16 streaming guide); P-21 is the contract.
    await page.goto(`/o/${orgSlug}/tickets/3`);
    await expect(
      page.getByRole("heading", { level: 1, name: P21_HEADING }),
    ).toBeVisible();

    // The customer's own closed ticket shows the pinned notice and no composer.
    const closedCounter = await run.pg.query<{ next_ticket_number: number }>(
      "select next_ticket_number from public.organizations where id = $1",
      [organizationId],
    );
    const closedNumber = closedCounter.rows[0].next_ticket_number;
    await run.seedTicket({
      organizationId,
      number: closedNumber,
      customerUserId: customer.id,
      subject: "Closed request",
      status: "closed",
    });
    await page.goto(`/o/${orgSlug}/tickets/${closedNumber}`);
    await expect(
      page.getByText(
        `This request is closed. A member of the E2E ${run.id} Ticket Create team can reopen it for you if you need more help.`,
      ),
    ).toBeVisible();
    await expect(
      page.getByRole("link", { name: "Start a new request" }),
    ).toHaveAttribute("href", `/o/${orgSlug}/tickets/new`);
    await expect(
      page.getByText("Replies arrive in a later release."),
    ).toHaveCount(0);
    await expect(page.locator("[data-request-composer]")).toHaveCount(0);

    // Staff on the shared ticket route now get P-10, with the internal note in
    // the staff thread rather than P-21.
    await run.signIn(request, page.context(), owner);
    await page.goto(`/o/${orgSlug}/tickets/1`);
    await expect(
      page.getByRole("heading", { level: 1, name: firstSubject }),
    ).toBeVisible();
    await expect(
      page.getByText("Internal triage note that must not leak"),
    ).toBeVisible();
    await expect(page.getByText("Only staff can see this")).toBeVisible();
    await expect(
      page.getByRole("heading", { level: 1, name: P21_HEADING }),
    ).toHaveCount(0);
  });

  test("a create submit after the session ends keeps the draft and key across sign-in", async ({
    page,
    request,
  }) => {
    await run.signIn(request, page.context(), customer);
    await page.setViewportSize({ width: 1440, height: 900 });
    const path = `/o/${orgSlug}/tickets/new`;
    await page.goto(path);

    const subject = page.getByLabel("Subject (required)");
    const description = page.getByLabel("Description (required)");
    const draftSubject = "Draft subject across sign-in";
    const draftDescription = "Draft description across sign-in.";
    await subject.fill(draftSubject);
    await description.fill(draftDescription);
    const keyInput = page.locator('input[name="idempotencyKey"]');
    const originalKey = await keyInput.inputValue();
    expect(originalKey).not.toBe("");

    await page.context().clearCookies();
    await page.getByRole("button", { name: "Submit request" }).click();

    const sessionNotice = page.getByText(
      "Your session has expired. Sign in again and try again.",
      { exact: true },
    );
    await expect(sessionNotice).toBeVisible();
    await expect(sessionNotice).toHaveCount(1);
    const next = encodeURIComponent(path);
    await expect(
      page.getByRole("link", { name: "Sign in", exact: true }),
    ).toHaveAttribute("href", `/login?reason=session-expired&next=${next}`);
    await expect(subject).toHaveValue(draftSubject);
    await expect(description).toHaveValue(draftDescription);
    await expect(keyInput).toHaveValue(originalKey);

    await run.signIn(request, page.context(), customer);
    await page.goto(path);

    await expect(subject).toHaveValue(draftSubject);
    await expect(description).toHaveValue(draftDescription);
    await expect(page.locator('input[name="idempotencyKey"]')).toHaveValue(
      originalKey,
    );

    await page.getByRole("button", { name: "Submit request" }).click();
    await page.waitForURL(`**/o/${orgSlug}/tickets/1`);
    await expect(
      page.getByRole("heading", { level: 1, name: draftSubject }),
    ).toBeVisible();
  });
});
