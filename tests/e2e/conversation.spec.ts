import type { Locator, Page, Route } from "@playwright/test";
import {
  DRAFT_STORAGE_PREFIX,
  PENDING_STORAGE_PREFIX,
} from "@/lib/drafts/session-drafts";
import { expectNoBlockingAxe } from "@/tests/support/axe";
import { box } from "@/tests/support/geometry";
import { waitForPageHydration } from "@/tests/support/hydration";
import { expect, test, type E2eUser, type Run } from "@/tests/support/run";

const OPEN_SUBJECT = "Cannot export my report";
const RESOLVED_SUBJECT = "Invoice copy";
const CLOSED_SUBJECT = "Old request";

// P-10 now carries polite regions in the rail controls and the conversation
// footer, so staff reply reads are scoped to the live reply composer. The
// header bell's own polite region is excluded here: P-18 owns its announcement
// in notifications.spec.ts, and a page-wide read would otherwise match both.
// The thread's own [data-thread-status] announcement is excluded too, since
// thread-pagination.spec.ts owns it and it sits in the same page scope.
function politeStatus(scope: Page | Locator) {
  return scope.locator(
    '[role="status"][aria-live="polite"]:not([data-notification-live]):not([data-thread-status])',
  );
}

// Reads the persisted composer drafts by key only: the value is another
// user's reply body and the test never needs it.
function storageKeys(page: Page, prefix: string): Promise<string[]> {
  return page.evaluate(
    (startsWith) =>
      Object.keys(sessionStorage).filter((key) => key.startsWith(startsWith)),
    `${prefix}:`,
  );
}

function draftKeys(page: Page): Promise<string[]> {
  return storageKeys(page, DRAFT_STORAGE_PREFIX);
}

function pendingKeys(page: Page): Promise<string[]> {
  return storageKeys(page, PENDING_STORAGE_PREFIX);
}

// Forwards the reply POST so the server really commits, then answers 500:
// the client loses the response while the message exists. Returns the
// idempotency key read from the intercepted payload.
async function loseReplyResponse(page: Page, ticketPath: string) {
  let sentKey = "";
  const pattern = `**${ticketPath}`;
  const handler = async (route: Route) => {
    const request = route.request();
    if (request.method() !== "POST" || !request.headers()["next-action"]) {
      await route.continue();
      return;
    }
    const body = request.postData() ?? "";
    sentKey =
      /idempotencyKey[^\r\n]*[\s\S]{0,200}?([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})/i.exec(
        body,
      )?.[1] ?? "";
    await route.fetch();
    await route.fulfill({
      status: 500,
      contentType: "text/plain",
      body: "forced lost response",
    });
  };
  await page.route(pattern, handler);
  return {
    sentKey: () => sentKey,
    stop: () => page.unroute(pattern, handler),
  };
}

const CONVERSATION = 'section[aria-label="Conversation"]';

async function openHydrated(page: Page, url: string) {
  await page.goto(url);
  await waitForPageHydration(page);
}

async function reloadHydrated(page: Page) {
  await page.reload();
  await waitForPageHydration(page);
}

test.describe("S-05 conversation journey", () => {
  let run: Run;
  let owner: E2eUser;
  let agent: E2eUser;
  let customer: E2eUser;
  let otherCustomer: E2eUser;
  let orgSlug: string;
  let organizationId: string;

  test.beforeEach(async ({ run: fixture }) => {
    run = fixture;
    owner = await run.createUser("conversation-owner", "Omar Owner");
    agent = await run.createUser("conversation-agent", "Ada Agent");
    customer = await run.createUser("conversation-customer", "Cara Customer");
    otherCustomer = await run.createUser("conversation-other", "Nia Customer");

    orgSlug = `e2e-${run.id}-conversation`;
    organizationId = await run.seedOrganization({
      name: `E2E ${run.id} Conversation`,
      slug: orgSlug,
      members: [
        { userId: owner.id, role: "owner" },
        { userId: agent.id, role: "agent" },
        { userId: customer.id, role: "customer" },
        { userId: otherCustomer.id, role: "customer" },
      ],
    });

    const openTicket = await run.seedTicket({
      organizationId,
      number: 1,
      customerUserId: customer.id,
      subject: OPEN_SUBJECT,
      status: "open",
    });
    await run.seedMessage({
      ticketId: openTicket,
      authorUserId: customer.id,
      visibility: "public",
      body: "The export button does nothing.",
    });

    const resolvedTicket = await run.seedTicket({
      organizationId,
      number: 2,
      customerUserId: customer.id,
      subject: RESOLVED_SUBJECT,
      status: "resolved",
    });
    await run.seedMessage({
      ticketId: resolvedTicket,
      authorUserId: customer.id,
      visibility: "public",
      body: "Please send a copy of the invoice.",
    });

    await run.seedTicket({
      organizationId,
      number: 3,
      customerUserId: customer.id,
      subject: CLOSED_SUBJECT,
      status: "closed",
    });
  });

  test("a customer and an agent exchange replies and the internal note stays staff-only", async ({
    page,
    request,
  }) => {
    await run.signIn(request, page.context(), customer);
    await page.setViewportSize({ width: 1440, height: 900 });
    await openHydrated(page, `/o/${orgSlug}/tickets/1`);

    const composer = page.getByRole("textbox", { name: "Reply" });
    await expect(composer).toBeEnabled();
    await expect(composer).toHaveAttribute("placeholder", "Write your message");
    await composer.fill("Here is a screenshot of the error.");
    await page.getByRole("button", { name: "Send reply" }).click();
    await expect(politeStatus(page)).toHaveText("Reply sent");
    await expect(
      page.locator("[data-message-entry]", {
        hasText: "Here is a screenshot of the error.",
      }),
    ).toHaveCount(1);

    // Reloading the detail adds no duplicate: the reply is idempotent.
    await reloadHydrated(page);
    await expect(
      page.locator("[data-message-entry]", {
        hasText: "Here is a screenshot of the error.",
      }),
    ).toHaveCount(1);

    // Enter alone sends; Shift+Enter only inserts a newline.
    const entries = page.locator("[data-message-entry]");
    await composer.fill("First line");
    await composer.press("Shift+Enter");
    await composer.pressSequentially("Second line");
    await expect(composer).toHaveValue("First line\nSecond line");
    await expect(entries).toHaveCount(2);
    await composer.press("Enter");
    await expect(politeStatus(page)).toHaveText("Reply sent");
    await expect(
      page.locator("[data-message-entry]", { hasText: "Second line" }),
    ).toHaveCount(1);
    await expect(entries).toHaveCount(3);

    // The agent works the queue row into P-10 and sees the customer reply.
    await run.signIn(request, page.context(), agent);
    await openHydrated(page, `/o/${orgSlug}/tickets?status=open`);
    const row = page
      .locator(`a[href^="/o/${orgSlug}/tickets/1?"]`)
      .filter({ hasText: OPEN_SUBJECT });
    await expect(row).toBeVisible();
    const rowHref = await row.getAttribute("href");
    expect(rowHref).not.toBeNull();
    expect(
      new URL(rowHref ?? "", "http://localhost").searchParams.get("from"),
    ).toBe(`/o/${orgSlug}/tickets?status=open`);
    await row.click();
    await page.waitForURL((url) => url.pathname === `/o/${orgSlug}/tickets/1`);

    await expect(
      page.getByRole("heading", { level: 1, name: OPEN_SUBJECT }),
    ).toBeVisible();
    await expect(
      page.locator("[data-message-entry]", {
        hasText: "Here is a screenshot of the error.",
      }),
    ).toHaveCount(1);

    // A public staff reply joins the same stream.
    await page.locator("#reply-body-public").fill("We are looking into it.");
    await page.getByRole("button", { name: "Send reply" }).click();
    await expect(
      politeStatus(page.locator("[data-reply-composer-live]")),
    ).toHaveText("Reply sent");
    await expect(
      page.locator("[data-message-entry]", {
        hasText: "We are looking into it.",
      }),
    ).toHaveCount(1);

    // The internal note uses the same composer with its own draft and panel,
    // and Enter sends it rather than inserting a newline.
    await page.getByRole("tab", { name: "Internal note" }).click();
    await page
      .locator("#reply-body-internal")
      .fill("Triage: the export worker is stuck.");
    await page.locator("#reply-body-internal").press("Enter");
    await expect(
      politeStatus(page.locator("[data-reply-composer-live]")),
    ).toHaveText("Internal note added");
    const internalEntry = page.locator(
      '[data-message-entry][data-visibility="internal"]',
    );
    await expect(internalEntry).toHaveCount(1);
    await expect(internalEntry).toContainText(
      "Triage: the export worker is stuck.",
    );
    await expect(internalEntry).toContainText("Only staff can see this");
    await expectNoBlockingAxe(page);

    // The customer sees the staff public reply and never the internal note.
    await run.signIn(request, page.context(), customer);
    await openHydrated(page, `/o/${orgSlug}/tickets/1`);
    await expect(page.getByText("We are looking into it.")).toBeVisible();
    await expect(
      page.getByText("Triage: the export worker is stuck."),
    ).toHaveCount(0);
    await expect(page.getByText("Only staff can see this")).toHaveCount(0);
  });

  test("the reply and internal-note panels carry independent idempotency keys", async ({
    page,
    request,
  }) => {
    await run.signIn(request, page.context(), agent);
    await page.setViewportSize({ width: 1440, height: 900 });
    await openHydrated(page, `/o/${orgSlug}/tickets/1`);

    const composer = page.locator("[data-reply-composer-live]");
    const key = composer.locator('input[name="idempotencyKey"]');

    const publicKey = await key.inputValue();
    await page.getByRole("tab", { name: "Internal note" }).click();
    await expect(key).not.toHaveValue(publicKey);
    const internalKey = await key.inputValue();

    // Each panel keeps its own key when the user moves between them.
    await page.getByRole("tab", { name: "Reply", exact: true }).click();
    await expect(key).toHaveValue(publicKey);
    await page.getByRole("tab", { name: "Internal note" }).click();
    await expect(key).toHaveValue(internalKey);
  });

  test("the same text sent as a reply and an internal note is never replayed across panels", async ({
    page,
    request,
  }) => {
    await run.signIn(request, page.context(), agent);
    await page.setViewportSize({ width: 1440, height: 900 });
    await openHydrated(page, `/o/${orgSlug}/tickets/1`);

    const composer = page.locator("[data-reply-composer-live]");
    const key = composer.locator('input[name="idempotencyKey"]');
    const status = politeStatus(composer);
    const text = "Same text from both panels.";
    const initialKey = await key.inputValue();

    await page.locator("#reply-body-public").fill(text);
    await page.getByRole("button", { name: "Send reply" }).click();
    await expect(status).toHaveText("Reply sent");
    // A success rotates only the key of the panel that sent.
    await expect(key).not.toHaveValue(initialKey);
    const publicKeyAfterSend = await key.inputValue();

    await page.getByRole("tab", { name: "Internal note" }).click();
    // The deterministic lost-response proxy: the internal panel still holds
    // its own key, never the public key a replay would match.
    await expect(key).not.toHaveValue(publicKeyAfterSend);
    await page.locator("#reply-body-internal").fill(text);
    await page.getByRole("button", { name: "Send reply" }).click();
    await expect(status).toHaveText("Internal note added");

    await expect(
      page.locator('[data-message-entry][data-visibility="public"]', {
        hasText: text,
      }),
    ).toHaveCount(1);
    await expect(
      page.locator('[data-message-entry][data-visibility="internal"]', {
        hasText: text,
      }),
    ).toHaveCount(1);
  });

  test("a failed send keeps the idempotency key and a successful send rotates it", async ({
    page,
    request,
  }) => {
    await run.signIn(request, page.context(), agent);
    await page.setViewportSize({ width: 1440, height: 900 });
    await openHydrated(page, `/o/${orgSlug}/tickets/1`);

    const composer = page.locator("[data-reply-composer-live]");
    const key = composer.locator('input[name="idempotencyKey"]');
    const status = politeStatus(composer);
    const initialKey = await key.inputValue();

    // An empty draft fails validation deterministically. The key is what a
    // lost-response retry would replay, so a failure must keep it unchanged.
    // requestSubmit() drives the form directly, the same path Enter takes.
    await composer
      .locator("form")
      .evaluate((form) => (form as HTMLFormElement).requestSubmit());
    await expect(composer.locator("#reply-body-error-public")).toHaveText(
      "Enter a reply.",
    );
    await expect(key).toHaveValue(initialKey);

    // Only a success rotates the key, so the next send is a new request.
    await page.locator("#reply-body-public").fill("A valid reply.");
    await page.getByRole("button", { name: "Send reply" }).click();
    await expect(status).toHaveText("Reply sent");
    await expect(key).not.toHaveValue(initialKey);
  });

  test("a lost reply response keeps the pending key so the retry does not duplicate", async ({
    page,
    request,
  }) => {
    await run.signIn(request, page.context(), agent);
    await page.setViewportSize({ width: 1440, height: 900 });
    const ticketPath = `/o/${orgSlug}/tickets/1`;
    await openHydrated(page, ticketPath);

    const composer = page.locator("[data-reply-composer-live]");
    const key = composer.locator('input[name="idempotencyKey"]');
    const status = politeStatus(composer);
    const entry = page.locator("[data-message-entry]", {
      hasText: `Lost response ${run.id}`,
    });
    await page.locator("#reply-body-public").fill(`Lost response ${run.id}`);
    const firstKey = await key.inputValue();

    const lost = await loseReplyResponse(page, ticketPath);
    await page.getByRole("button", { name: "Send reply" }).click();
    await expect(page.getByText("Something went wrong")).toBeVisible();
    expect(lost.sentKey()).toBe(firstKey);
    await lost.stop();

    // The server committed even though the client saw a failure.
    await reloadHydrated(page);
    await expect(entry).toHaveCount(1);
    // The restored draft carries the key it was sent with, not a fresh one.
    await expect(page.locator("#reply-body-public")).toHaveValue(
      `Lost response ${run.id}`,
    );
    await expect(key).toHaveValue(firstKey);
    expect(await pendingKeys(page)).toHaveLength(1);

    // The other visibility keeps its own key and empty draft.
    await page.getByRole("tab", { name: "Internal note" }).click();
    await expect(key).not.toHaveValue(firstKey);
    await expect(page.locator("#reply-body-internal")).toHaveValue("");
    await page.getByRole("tab", { name: "Reply", exact: true }).click();

    await page.getByRole("button", { name: "Send reply" }).click();
    await expect(status).toHaveText("Reply sent");
    await expect(entry).toHaveCount(1);
    expect(await draftKeys(page)).toEqual([]);
    expect(await pendingKeys(page)).toEqual([]);
  });

  test("editing a restored draft after a lost response rotates the pending key", async ({
    page,
    request,
  }) => {
    await run.signIn(request, page.context(), agent);
    await page.setViewportSize({ width: 1440, height: 900 });
    const ticketPath = `/o/${orgSlug}/tickets/1`;
    await openHydrated(page, ticketPath);

    const composer = page.locator("[data-reply-composer-live]");
    const key = composer.locator('input[name="idempotencyKey"]');
    const status = politeStatus(composer);
    const firstBody = `First body ${run.id}`;
    const secondBody = `Edited body ${run.id}`;
    await page.locator("#reply-body-public").fill(firstBody);
    const firstKey = await key.inputValue();

    const lost = await loseReplyResponse(page, ticketPath);
    await page.getByRole("button", { name: "Send reply" }).click();
    await expect(page.getByText("Something went wrong")).toBeVisible();
    await lost.stop();

    await reloadHydrated(page);
    await expect(key).toHaveValue(firstKey);

    // A different normalised body can never reuse the old key: the server
    // would replay the first message and silently drop this content.
    await page.locator("#reply-body-public").fill(secondBody);
    await expect(key).not.toHaveValue(firstKey);
    expect(await pendingKeys(page)).toEqual([]);

    await page.getByRole("button", { name: "Send reply" }).click();
    await expect(status).toHaveText("Reply sent");
    // Both messages exist: the trade-off of showing the new content.
    await expect(
      page.locator("[data-message-entry]", { hasText: firstBody }),
    ).toHaveCount(1);
    await expect(
      page.locator("[data-message-entry]", { hasText: secondBody }),
    ).toHaveCount(1);
    expect(await draftKeys(page)).toEqual([]);
    expect(await pendingKeys(page)).toEqual([]);
  });

  test("signing out clears a pending send and another viewer never restores it", async ({
    page,
    request,
  }) => {
    await run.signIn(request, page.context(), agent);
    await page.setViewportSize({ width: 1440, height: 900 });
    const ticketPath = `/o/${orgSlug}/tickets/1`;
    await openHydrated(page, ticketPath);

    const composer = page.locator("[data-reply-composer-live]");
    const key = composer.locator('input[name="idempotencyKey"]');
    const body = `Pending across sign-out ${run.id}`;
    await page.locator("#reply-body-public").fill(body);
    const firstKey = await key.inputValue();

    const lost = await loseReplyResponse(page, ticketPath);
    await page.getByRole("button", { name: "Send reply" }).click();
    await expect(page.getByText("Something went wrong")).toBeVisible();
    await lost.stop();

    await reloadHydrated(page);
    await expect(key).toHaveValue(firstKey);
    expect(await pendingKeys(page)).toHaveLength(1);

    await page.getByRole("button", { name: /Account menu for/ }).click();
    await page.getByRole("menuitem", { name: "Sign out" }).click();
    await page.waitForURL("**/login");

    expect(await draftKeys(page)).toEqual([]);
    expect(await pendingKeys(page)).toEqual([]);

    // Another account on the same browser sees no restored draft or key.
    await run.signIn(request, page.context(), owner);
    await openHydrated(page, ticketPath);
    await expect(page.locator("#reply-body-public")).toHaveValue("");
    await expect(key).not.toHaveValue(firstKey);
  });

  test("a reply after the session is lost becomes a saved reply with both exits", async ({
    page,
    request,
  }) => {
    await run.signIn(request, page.context(), customer);
    await page.setViewportSize({ width: 1440, height: 900 });
    await openHydrated(page, `/o/${orgSlug}/tickets/1`);

    const draft = "Saved after the session was lost.";
    await page.locator("#reply-body").fill(draft);
    await page.context().clearCookies();
    await page.getByRole("button", { name: "Send reply" }).click();

    await expect(
      page.getByRole("heading", { level: 2, name: "Your session ended" }),
    ).toBeVisible();
    await expect(
      page.getByText(
        "Sign in to send your reply. You will come back to this ticket.",
      ),
    ).toBeVisible();
    await expect(page.locator("#reply-body")).toHaveCount(0);
    await expect(page.getByText(draft)).toBeVisible();
    await expect(
      page.getByRole("heading", { level: 3, name: "Saved reply" }),
    ).toBeVisible();
    // The desktop saved-reply card carries the Not-sent strip and the
    // saved-at line captured when the session was lost.
    await expect(page.locator("[data-saved-reply-not-sent]")).toContainText(
      "Not sent",
    );
    await expect(page.locator("[data-saved-reply-not-sent]")).toContainText(
      "This reply was saved when your session ended.",
    );
    await expect(page.locator("[data-saved-reply] time")).toHaveText(
      /^Saved \d{1,2} \w{3} at \d{2}:\d{2}$/,
    );

    const next = encodeURIComponent(`/o/${orgSlug}/tickets/1`);
    await expect(
      page.getByRole("link", { name: "Sign in again" }),
    ).toHaveAttribute("href", `/login?reason=session-expired&next=${next}`);
    await expect(
      page.getByRole("link", { name: "Go to your requests" }),
    ).toHaveAttribute("href", `/o/${orgSlug}/tickets`);
    await expectNoBlockingAxe(page);
  });

  test("a staff reply after the session is lost offers the queue", async ({
    page,
    request,
  }) => {
    await run.signIn(request, page.context(), agent);
    await page.setViewportSize({ width: 1440, height: 900 });
    await openHydrated(page, `/o/${orgSlug}/tickets/1`);

    await page.locator("#reply-body-public").fill("Staff draft after expiry.");
    await page.context().clearCookies();
    await page.getByRole("button", { name: "Send reply" }).click();

    await expect(
      page.getByRole("heading", { level: 2, name: "Your session ended" }),
    ).toBeVisible();
    await expect(page.locator("#reply-body-public")).toHaveCount(0);
    await expect(page.getByText("Staff draft after expiry.")).toBeVisible();
    await expect(page.locator("[data-saved-reply-not-sent]")).toContainText(
      "Not sent",
    );
    await expect(page.locator("[data-saved-reply] time")).toBeVisible();
    await expect(
      page.getByRole("link", { name: "Go to the queue" }),
    ).toHaveAttribute("href", `/o/${orgSlug}/tickets`);
    await expectNoBlockingAxe(page);
  });

  test("a customer saved reply survives the sign-in round trip and clears after sending", async ({
    page,
    request,
  }) => {
    await run.signIn(request, page.context(), customer);
    await page.setViewportSize({ width: 1440, height: 900 });
    await openHydrated(page, `/o/${orgSlug}/tickets/1`);

    const draft = "Customer draft kept across sign-in.";
    await page.locator("#reply-body").fill(draft);
    await page.context().clearCookies();
    await page.getByRole("button", { name: "Send reply" }).click();
    await expect(
      page.getByRole("heading", { level: 3, name: "Saved reply" }),
    ).toBeVisible();

    await run.signIn(request, page.context(), customer);
    await openHydrated(page, `/o/${orgSlug}/tickets/1`);
    await expect(page.locator("#reply-body")).toHaveValue(draft);

    await page.getByRole("button", { name: "Send reply" }).click();
    await expect(politeStatus(page)).toHaveText("Reply sent");
    await expect(
      page.locator("[data-message-entry]", { hasText: draft }),
    ).toHaveCount(1);
    expect(await draftKeys(page)).toEqual([]);
  });

  test("a staff internal-note draft survives the sign-in round trip and clears after sending", async ({
    page,
    request,
  }) => {
    await run.signIn(request, page.context(), agent);
    await page.setViewportSize({ width: 1440, height: 900 });
    await openHydrated(page, `/o/${orgSlug}/tickets/1`);

    await page.getByRole("tab", { name: "Internal note" }).click();
    const draft = "Internal draft kept across sign-in.";
    await page.locator("#reply-body-internal").fill(draft);
    await page.context().clearCookies();
    await page.getByRole("button", { name: "Send reply" }).click();
    await expect(
      page.getByRole("heading", { level: 3, name: "Saved reply" }),
    ).toBeVisible();

    await run.signIn(request, page.context(), agent);
    await openHydrated(page, `/o/${orgSlug}/tickets/1`);
    await page.getByRole("tab", { name: "Internal note" }).click();
    await expect(page.locator("#reply-body-internal")).toHaveValue(draft);

    await page.getByRole("button", { name: "Send reply" }).click();
    await expect(
      politeStatus(page.locator("[data-reply-composer-live]")),
    ).toHaveText("Internal note added");
    await expect(
      page.locator('[data-message-entry][data-visibility="internal"]', {
        hasText: draft,
      }),
    ).toHaveCount(1);
    expect(await draftKeys(page)).toEqual([]);
  });

  test("a saved draft is scoped to its viewer and never restored for another user", async ({
    page,
    request,
  }) => {
    await run.signIn(request, page.context(), agent);
    await page.setViewportSize({ width: 1440, height: 900 });
    await openHydrated(page, `/o/${orgSlug}/tickets/1`);

    const draft = "Agent-only draft.";
    await page.locator("#reply-body-public").fill(draft);
    const agentKeys = await draftKeys(page);
    expect(agentKeys).toHaveLength(1);
    expect(agentKeys[0]).toContain(agent.id);

    // A different staff user on the same browser and ticket: the key is
    // viewer-scoped, so the composer is empty and the first draft is untouched.
    await run.signIn(request, page.context(), owner);
    await openHydrated(page, `/o/${orgSlug}/tickets/1`);
    await expect(page.locator("#reply-body-public")).toHaveValue("");
    expect(await draftKeys(page)).toEqual(agentKeys);
  });

  test("signing out clears saved drafts before the next user signs in", async ({
    page,
    request,
  }) => {
    await run.signIn(request, page.context(), agent);
    await page.setViewportSize({ width: 1440, height: 900 });
    await openHydrated(page, `/o/${orgSlug}/tickets/1`);

    await page
      .locator("#reply-body-public")
      .fill("Draft that must not outlive sign-out.");
    expect(await draftKeys(page)).toHaveLength(1);

    await page.getByRole("button", { name: /Account menu for/ }).click();
    await page.getByRole("menuitem", { name: "Sign out" }).click();
    await page.waitForURL("**/login");

    expect(await draftKeys(page)).toEqual([]);

    await run.signIn(request, page.context(), owner);
    await openHydrated(page, `/o/${orgSlug}/tickets/1`);
    await expect(page.locator("#reply-body-public")).toHaveValue("");
  });

  test("a resolved reply warns, reopens and announces; closed has no composer", async ({
    page,
    request,
  }) => {
    await run.signIn(request, page.context(), customer);
    await page.setViewportSize({ width: 1440, height: 900 });
    await openHydrated(page, `/o/${orgSlug}/tickets/2`);

    await expect(
      page.getByText(
        `Sending a reply reopens this request. E2E ${run.id} Conversation will see it as open again.`,
      ),
    ).toBeVisible();
    // The warning sits in flow above the composer: it never paints over
    // the last (here only) thread message.
    const warningBox = await box(page.locator("[data-resolved-warning]"));
    const lastEntryBox = await box(page.locator("[data-message-entry]").last());
    expect(warningBox.y).toBeGreaterThanOrEqual(
      lastEntryBox.y + lastEntryBox.height,
    );
    await expectNoBlockingAxe(page);

    await page.locator("#reply-body").fill("Here is the copy you asked for.");
    await page.getByRole("button", { name: "Send reply" }).click();
    await expect(politeStatus(page)).toHaveText(
      "Reply sent. Your request is open again.",
    );
    await expect(
      page.getByText("Here is the copy you asked for."),
    ).toBeVisible();
    const head = page.locator("header", {
      has: page.getByRole("heading", { level: 1, name: RESOLVED_SUBJECT }),
    });
    await expect(head.getByText("Open", { exact: true })).toBeVisible();

    // A staff closed ticket keeps the rail and thread but drops the composer.
    await run.signIn(request, page.context(), agent);
    await page.goto(`/o/${orgSlug}/tickets/3`);
    const closedNotice = page.locator("[data-staff-closed-notice-live]");
    await expect(closedNotice.getByText("This ticket is closed")).toBeVisible();
    // At desktop width the long responsive body is the visible one.
    await expect(
      closedNotice.getByText(
        "Customers and staff cannot reply until the ticket is reopened. Reopening returns it to the queue with its history intact.",
        { exact: true },
      ),
    ).toBeVisible();
    await expect(page.locator("#reply-body-public")).toHaveCount(0);
  });

  test("the back link restores the queue URL and the rail crosses the widths", async ({
    page,
    request,
  }) => {
    await run.signIn(request, page.context(), agent);
    await page.setViewportSize({ width: 1440, height: 900 });
    await openHydrated(page, `/o/${orgSlug}/tickets?status=open`);

    const row = page
      .locator(`a[href^="/o/${orgSlug}/tickets/1?"]`)
      .filter({ hasText: OPEN_SUBJECT });
    await row.click();
    await page.waitForURL((url) => url.pathname === `/o/${orgSlug}/tickets/1`);

    // The head's back link reads "Queue" now; scope to the ticket head so the
    // staff navigation's own Queue link never collides with it.
    const back = page
      .locator("header", {
        has: page.getByRole("heading", { level: 1, name: OPEN_SUBJECT }),
      })
      .getByRole("link", { name: "Queue", exact: true });
    await expect(back).toHaveAttribute(
      "href",
      `/o/${orgSlug}/tickets?status=open`,
    );
    await back.click();
    await page.waitForURL(
      (url) =>
        url.pathname === `/o/${orgSlug}/tickets` &&
        url.search === "?status=open",
    );

    await openHydrated(page, `/o/${orgSlug}/tickets/1`);
    await expect(page.locator("[data-ticket-rail]")).toBeVisible();
    await expect(page.locator("[data-ticket-summary]")).toBeHidden();
    const railBox = await box(page.locator("[data-ticket-rail]"));
    const threadBox = await box(page.locator(CONVERSATION));
    expect(railBox.x).toBeGreaterThan(threadBox.x);

    await page.setViewportSize({ width: 834, height: 900 });
    await expect(page.locator("[data-ticket-rail]")).toBeHidden();
    await expect(page.locator("[data-ticket-summary]")).toBeVisible();
    // The bounded staff column pins the composer inside the first viewport
    // on a tablet, and the thread list keeps its md padding so timestamps
    // never sit flush with the card edge.
    const composerBox = await box(page.locator("[data-reply-composer]"));
    expect(composerBox.y + composerBox.height).toBeLessThanOrEqual(900);
    expect(
      await page.evaluate(() => document.documentElement.scrollHeight),
    ).toBeLessThanOrEqual(900);
    const threadPadding = await page
      .locator("ul[data-staff-thread]")
      .evaluate((list) => getComputedStyle(list).paddingLeft);
    expect(threadPadding).toBe("24px");
    const details = page.getByRole("button", { name: "Ticket details" });
    await details.click();
    const sheet = page.getByRole("dialog", { name: "Ticket details" });
    await expect(sheet).toBeVisible();
    for (const label of ["Assignee", "Priority", "Status", "Requester"]) {
      await expect(sheet.getByText(label, { exact: true })).toBeVisible();
    }
    // The sheet orders Status, Priority, Assignee radiogroups, then the
    // requester fact with its request count.
    const groupOrder = await sheet
      .locator("[data-detail-radiogroup]")
      .evaluateAll((groups) =>
        groups.map((group) => group.getAttribute("data-detail-radiogroup")),
      );
    expect(groupOrder).toEqual(["status", "priority", "assigneeUserId"]);
    await expect(
      sheet.getByRole("radio", { name: "Unassigned" }),
    ).toBeChecked();
    await expect(sheet.getByRole("radio", { name: "Normal" })).toBeChecked();
    await expect(sheet.getByRole("radio", { name: "Open" })).toBeChecked();
    // Cara Customer owns all three seeded tickets in this organisation.
    await expect(sheet.getByText("3 requests", { exact: true })).toBeVisible();
    await expect(
      sheet.getByText("Changing the priority arrives in a later release."),
    ).toHaveCount(0);
    await expect(
      sheet.getByText("Changing the status arrives in a later release."),
    ).toHaveCount(0);
    await page.keyboard.press("Escape");
    await expect(sheet).toBeHidden();
    await expect(details).toBeFocused();
  });

  test("the head Change status expands the rail editor and a tile submits", async ({
    page,
    request,
  }) => {
    await run.signIn(request, page.context(), agent);
    await page.setViewportSize({ width: 1440, height: 900 });
    await openHydrated(page, `/o/${orgSlug}/tickets/1`);

    const railScope = page.locator("[data-ticket-rail]");
    // The rail rests read-only behind quiet Change actions, one per fact.
    for (const section of ["Assignee", "Priority", "Status"]) {
      await expect(
        railScope.getByRole("button", { name: `Change ${section}` }),
      ).toBeVisible();
    }
    // Scoped by its data hook: the rail's "Change Status" section button
    // would otherwise collide with the head trigger's accessible name.
    const changeStatus = page.locator("[data-change-status]");
    await expect(changeStatus).toBeVisible();

    await changeStatus.click();
    const editor = page.locator('[data-rail-editor="status"]');
    await expect(editor).toBeVisible();
    const openTile = editor.getByRole("radio", { name: "Open" });
    await expect(openTile).toBeChecked();
    await expect(openTile).toBeFocused();
    // SPEC-illegal tiles from open stay disabled and can never submit.
    await expect(editor.getByRole("radio", { name: "Closed" })).toBeDisabled();
    await expect(
      editor.getByRole("radio", { name: "In progress" }),
    ).toBeEnabled();

    await editor
      .locator("label[data-detail-choice]", { hasText: "In progress" })
      .click();
    await expect(
      politeStatus(page.locator("[data-status-control]")),
    ).toHaveText("Status changed to In progress");
    await expect(
      page.locator("header").getByText("In progress", { exact: true }),
    ).toBeVisible();

    // Escape collapses the editor without another write and returns focus
    // to the section's Change button.
    await openTile.focus();
    await page.keyboard.press("Escape");
    await expect(editor).toBeHidden();
    await expect(
      railScope.getByRole("button", { name: "Change Status" }),
    ).toBeFocused();
  });
});
