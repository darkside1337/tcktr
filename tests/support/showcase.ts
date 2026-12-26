import { existsSync, readFileSync } from "node:fs";
import { parseEnv } from "node:util";
import {
  expect,
  test as base,
  type APIRequestContext,
  type BrowserContext,
  type Locator,
  type Page,
  type Response,
} from "@playwright/test";
import pg from "pg";
import {
  DEMO_MISSION_TICKET,
  DEMO_ORGANISATION,
  DEMO_PEOPLE,
  demoLandingPath,
} from "@/features/demo/domain";
import { assertLocalValue } from "@/lib/db/local-url";
import { expectNoBlockingAxe } from "./axe";
import { box, settle } from "./geometry";
import { SHOWCASE_BASE_URL } from "./showcase-harness";

export const DEMO_COOKIE = "tcktr_demo_assignment";
export const DEMO_TOUR_COOKIE = "tcktr_demo_tour";
export const MISSION_SUBJECT = DEMO_MISSION_TICKET.subject;
export const LOBBY_PATH = "/";
export const TOUR_EXPIRY_ANNOUNCEMENT =
  "This demo has expired. Returning to the lobby.";

export type ShowcaseAssignment = {
  slug: string;
  missionPath: string;
  customerLanding: string;
  staffLanding: string;
};

// public.organizations.slug and organization_slugs are globally unique, so the
// base slug only goes to the first free sandbox; fallbacks get a suffix. Every
// helper reads the slug from that assignment's real redirect/Location instead
// of assuming the base slug.
export function isDemoAssignmentSlug(slug: string): boolean {
  return (
    slug === DEMO_ORGANISATION.slug ||
    slug.startsWith(`${DEMO_ORGANISATION.slug}-`)
  );
}

function decodeSlug(encoded: string): string {
  try {
    return decodeURIComponent(encoded);
  } catch {
    return encoded;
  }
}

export function missionSlugFromPath(pathname: string): string | null {
  const match = new RegExp(
    `^/o/([^/]+)/tickets/${DEMO_MISSION_TICKET.number}$`,
  ).exec(pathname);
  return match ? decodeSlug(match[1]) : null;
}

function slugFromOrgPath(pathname: string): string | null {
  const match = /^\/o\/([^/]+)(?:\/|$)/.exec(pathname);
  return match ? decodeSlug(match[1]) : null;
}

function assignmentForSlug(slug: string): ShowcaseAssignment {
  return {
    slug,
    missionPath: `${demoLandingPath("customer", slug)}/${DEMO_MISSION_TICKET.number}`,
    customerLanding: demoLandingPath("customer", slug),
    staffLanding: demoLandingPath("agent", slug),
  };
}

function assignmentFromMissionRedirect(
  location: string | undefined,
  action: "start" | "reset",
): ShowcaseAssignment {
  const pathname = new URL(location ?? "", SHOWCASE_BASE_URL).pathname;
  const slug = missionSlugFromPath(pathname);
  expect(
    slug,
    `${action} redirects to a Harbour Supply mission path (${pathname})`,
  ).not.toBeNull();
  if (!slug) {
    throw new Error(`Unexpected ${action} redirect location: ${pathname}`);
  }
  expect(
    isDemoAssignmentSlug(slug),
    `${action} redirect slug is a Harbour Supply slug (${slug})`,
  ).toBe(true);
  const assignment = assignmentForSlug(slug);
  expect(pathname).toBe(assignment.missionPath);
  return assignment;
}

const pageAssignments = new WeakMap<Page, ShowcaseAssignment>();

export function activeAssignment(page: Page): ShowcaseAssignment {
  const stored = pageAssignments.get(page);
  if (stored) return stored;
  const slug = slugFromOrgPath(new URL(page.url()).pathname);
  if (!slug) {
    throw new Error(
      `No showcase assignment recorded for ${page.url()}; call startShowcase first`,
    );
  }
  const assignment = assignmentForSlug(slug);
  pageAssignments.set(page, assignment);
  return assignment;
}

export function personaLanding(page: Page, persona: DemoPersona): string {
  return demoLandingPath(persona, activeAssignment(page).slug);
}

export function forgetAssignment(page: Page): void {
  pageAssignments.delete(page);
}

export const SHOWCASE_VIEWPORTS = {
  desktop: { width: 1440, height: 900 },
  phone: { width: 390, height: 844 },
} as const satisfies Record<string, { width: number; height: number }>;

export type ShowcaseViewport = keyof typeof SHOWCASE_VIEWPORTS;

export type DemoPersona = "customer" | "agent" | "owner";

export const PERSONA_UI = {
  customer: {
    name: DEMO_PEOPLE.customer.name,
    role: "Customer",
    switchName: "Switch to Maya Chen, customer",
  },
  agent: {
    name: DEMO_PEOPLE.agent.name,
    role: "Agent",
    switchName: "Switch to Jordan Blake, agent",
  },
  owner: {
    name: DEMO_PEOPLE.owner.name,
    role: "Owner",
    switchName: "Switch to Priya Nair, owner",
  },
} as const satisfies Record<
  DemoPersona,
  { name: string; role: string; switchName: string }
>;

export const LOBBY = {
  eyebrow: "Live demo · no sign-up",
  title: "Try a real helpdesk in ninety seconds.",
  lead: "You are Maya, Jordan and Priya in one private, seeded workspace. Reply as a customer, answer as support, then switch back and see what Maya never receives.",
  cta: "Take the 90-second tour",
  caption: "Every visit gets a fresh, temporary workspace.",
  outlineLabel: "Tour outline",
  outline: [
    "Reply as Maya, the customer",
    "Answer as Jordan, support",
    "Return to Maya, the customer",
    "See Priya's receipt, the owner",
  ],
  nav: {
    Architecture:
      "https://github.com/darkside1337/tcktr/blob/main/docs/ARCHITECTURE.md",
    Tests: "https://github.com/darkside1337/tcktr/tree/main/features",
    ADRs: "https://github.com/darkside1337/tcktr/blob/main/docs/adr/README.md",
    "Design system": "/design-system",
  },
  proof: [
    {
      title: "Real sessions",
      body: "Every persona is a separate Supabase Auth user with a real session. Nothing here is mocked.",
    },
    {
      title: "Enforced in the database",
      body: "Row-level security decides which rows each session can read. Internal notes never reach the customer's browser.",
    },
    {
      title: "Disposable by design",
      body: "Fresh identities and an organisation per visit; retired on Reset, Exit or expiry and removed by the cleanup sweep.",
    },
  ],
  source: "https://github.com/darkside1337/tcktr",
  sourceLabel: "View the source",
  skip: "Skip to main content",
} as const;

export const DIALOGS = {
  reset: {
    title: "Reset the demo workspace?",
    body: "This retires this workspace, including every reply and internal note in it, and starts a fresh one. Nothing from this visit is kept.",
    confirm: "Reset workspace",
  },
  exit: {
    title: "Exit the demo workspace?",
  },
} as const;

export const GUIDE = {
  resume: "Resume tour",
  skip: "Skip tour",
  pre: {
    label: "Step 1 of 4 · Your turn",
    title: "Your turn",
    body: "You are Maya, the customer. Reply to Jordan's update in the composer below.",
    replyAnchor: "Reply below",
  },
  step1: {
    label: "Step 1 of 4 · Done",
    title: "Maya's reply is in",
    body: "Maya's reply is now in the thread. Continue as Jordan to answer as support.",
    continueLabel: "Continue as Jordan",
    skip: "Skip tour",
  },
  step2: {
    label: "Step 2 of 4",
    title: "Answer as support",
    body: "You are Jordan, the agent. Finish all three steps to continue as Maya.",
    blockedTitle: "Maya needs to reply first",
    blockedBody:
      "Maya hasn't replied to the tour yet. Switch to Maya to send the reply, then come back as Jordan.",
    checklist: {
      assigned: "Assigned to yourself",
      replied: "Replied publicly to Maya",
      noted: "Added an internal note",
    },
    status: {
      done: "Done",
      pending: "Pending",
      waitingForMaya: "Waiting for Maya's tour reply",
    },
    continueLabel: "Continue as Maya",
    skip: "Skip tour",
  },
  step3: {
    kicker: "What just happened · Step 3 of 4",
    title: "Maya can't receive internal notes.",
    body: "This is Maya's view of TCK-1046. Internal notes stay on the support side and never reach a customer's page or thread.",
    facts: [
      ["Visible to Maya", "Public replies and status changes"],
      ["Filtered by row-level security", "Internal notes"],
      ["Not selected for customers", "Priority and assignee"],
    ],
    links: [
      [
        "See the RLS policy test",
        "https://github.com/darkside1337/tcktr/blob/eacc10c/features/conversations/tests/queries.integration.test.ts",
      ],
      [
        "Read the visibility decision",
        "https://github.com/darkside1337/tcktr/blob/eacc10c/docs/adr/0006-derived-record-visibility.md",
      ],
    ],
    continueLabel: "Continue as Priya",
    skip: "Skip tour",
  },
  step4: {
    label: "Step 4 of 4",
    title: "Priya sees the whole record",
    body: "You are Priya, the owner. TCK-1046 now shows the work:",
    evidence: [
      ["Ticket history", "Jordan Blake assigned the ticket to Jordan Blake"],
      ["Conversation", "Jordan Blake sent a public reply to Maya Chen"],
      ["Internal note", "Jordan Blake added an internal note (staff only)"],
    ],
    openHistory: "Open ticket history",
    explore: "Explore freely",
    nextLabel: "Step 4 of 4 · Next step",
    nextTitle: "One record is still missing",
    nextBody:
      "You are Priya, the owner. One record is still missing for TCK-1046.",
    awaitingMayaTitle: "Start with Maya's reply",
    awaitingMayaBody:
      "You are Priya, the owner. The receipt needs Maya's tour reply first.",
    missing: {
      history: "Assign TCK-1046 to Jordan to complete the receipt.",
      conversation: "Send Jordan's public reply to complete the receipt.",
      note: "Add Jordan's internal note to complete the receipt.",
    },
    notAdded: "Not added yet",
    pendingStatus: "Pending",
  },
  recovery: {
    kicker: "Tour paused",
    closed: {
      title: "This ticket is closed.",
      body: "The tour needs an open TCK-1046. Reset the demo to start again with a fresh workspace.",
    },
    missing: {
      title: "This ticket is missing.",
      body: "The tour needs TCK-1046, but it is not available in this workspace. Reset the demo to start again with a fresh workspace.",
    },
    composer: {
      title: "You can't reply on this ticket.",
      body: "The tour needs an open TCK-1046 with a reply composer. Reset the demo to start again with a fresh workspace.",
    },
    membership: {
      title: "You no longer have access to this workspace.",
      body: "This demo session has lost its membership. Reset the demo to start again with a fresh workspace.",
    },
    role: {
      title: "Your role no longer fits this tour.",
      body: "This demo session no longer has the role the tour needs. Reset the demo to start again with a fresh workspace.",
    },
  },
} as const;

export const UPLOADS_OFF_COPY = "Attachments are off in the demo.";

export function setShowcaseViewport(
  page: Page,
  viewport: ShowcaseViewport,
): Promise<void> {
  return page.setViewportSize(SHOWCASE_VIEWPORTS[viewport]);
}

export function demoOriginHeaders(): Record<string, string> {
  return {
    Origin: new URL(SHOWCASE_BASE_URL).origin,
    "Sec-Fetch-Site": "same-origin",
  };
}

async function assignmentCookie(context: BrowserContext) {
  const cookies = await context.cookies();
  return cookies.find((candidate) => candidate.name === DEMO_COOKIE);
}

async function contextCookie(context: BrowserContext, name: string) {
  const cookies = await context.cookies();
  return cookies.find((candidate) => candidate.name === name);
}

export async function tourCookie(context: BrowserContext) {
  return contextCookie(context, DEMO_TOUR_COOKIE);
}

export async function expectTourFreeCookie(context: BrowserContext) {
  const cookie = await tourCookie(context);
  expect(cookie, "the tour free cookie is set").toBeDefined();
  expect(cookie?.value, "the cookie is bound to the assignment").toMatch(
    /^free(?::|%3A)[0-9a-f-]{36}$/i,
  );
  expect(cookie?.httpOnly).toBe(true);
  expect(cookie?.sameSite).toBe("Lax");
  expect(cookie?.path).toBe("/");
  return cookie!;
}

export async function expectNoTourCookie(context: BrowserContext) {
  const cookie = await tourCookie(context);
  expect(cookie, "the tour free cookie is absent").toBeUndefined();
}

export function actionLocator(page: Page, name: string): Locator {
  return page
    .getByRole("button", { name, exact: true })
    .or(page.getByRole("link", { name, exact: true }));
}

export function customerComposer(page: Page): Locator {
  return page
    .locator("[data-request-composer], form[aria-label='Reply composer']")
    .first();
}

export function staffComposer(page: Page): Locator {
  return page.locator("[data-reply-composer]").first();
}

export async function startShowcase(page: Page): Promise<void> {
  await page.goto(LOBBY_PATH);
  await expect(
    page.getByRole("heading", { level: 1, name: LOBBY.title }),
  ).toBeVisible();

  const starts: Array<{
    method: string;
    status: number;
    headers: Record<string, string>;
  }> = [];
  const onResponse = (response: Response) => {
    if (new URL(response.url()).pathname === "/api/demo/start") {
      starts.push({
        method: response.request().method(),
        status: response.status(),
        headers: response.headers(),
      });
    }
  };
  page.on("response", onResponse);
  try {
    await page.getByRole("button", { name: LOBBY.cta }).click();
    await page.waitForURL((url) => missionSlugFromPath(url.pathname) !== null);
  } finally {
    page.off("response", onResponse);
  }

  const start = starts.at(-1);
  expect(start, "the CTA POSTs to /api/demo/start").toBeDefined();
  expect(start?.method).toBe("POST");
  expect([302, 303, 307]).toContain(start?.status);
  const assignment = assignmentFromMissionRedirect(
    start?.headers.location,
    "start",
  );
  expect(new URL(page.url()).pathname).toBe(assignment.missionPath);
  pageAssignments.set(page, assignment);
  expect(start?.headers["cache-control"] ?? "").toContain("no-store");
  await expect(
    page.getByRole("heading", { level: 1, name: MISSION_SUBJECT }),
  ).toBeVisible();
  const cookie = await assignmentCookie(page.context());
  expect(cookie, "the assignment cookie is set").toBeDefined();
}

export async function switchPersona(
  page: Page,
  persona: DemoPersona,
): Promise<void> {
  const target = PERSONA_UI[persona];
  const landing = personaLanding(page, persona);
  const button = page.getByRole("button", { name: target.switchName });
  await expect(button).toBeVisible();
  await button.click();
  await page.waitForURL((url) => url.pathname === landing);
  await expect(button).toHaveAttribute("aria-pressed", "true");
}

export async function expectMissionSwitchForm(
  page: Page,
  label: string,
  persona: DemoPersona,
): Promise<Locator> {
  const button = actionLocator(page, label);
  await expect(button).toBeVisible();
  const form = await button.evaluate((element) => {
    const owner = element.closest("form");
    if (!owner) return null;
    const field = (name: string) =>
      owner.querySelector(`input[name="${name}"]`)?.getAttribute("value") ??
      null;
    return {
      action: owner.getAttribute("action"),
      method: owner.getAttribute("method"),
      persona: field("persona"),
      intent: field("intent"),
    };
  });
  expect(form, `${label} is a mission switch form`).toEqual({
    action: "/api/demo/switch",
    method: "post",
    persona,
    intent: "mission",
  });
  return button;
}

export type ClickGuideContinueOptions = {
  focusId?: "tk-tour-title" | "tk-reveal-title";
};

export async function clickGuideContinue(
  page: Page,
  label: string,
  persona: DemoPersona,
  options?: ClickGuideContinueOptions,
): Promise<void> {
  const targetLanding =
    persona === "owner"
      ? personaLanding(page, persona)
      : activeAssignment(page).missionPath;
  const button = await expectMissionSwitchForm(page, label, persona);
  await button.click();
  await page.waitForURL((url) => url.pathname === targetLanding);
  if (options?.focusId) {
    await expect(
      page.locator(`#${options.focusId}`),
      `${options.focusId} receives focus after Continue`,
    ).toBeFocused();
  } else {
    await expect(
      page.locator("#tk-tour-title:focus, #tk-reveal-title:focus"),
      "the guide heading receives focus after Continue",
    ).toHaveCount(1);
  }
  expect(
    new URL(page.url()).searchParams.has("tour"),
    "TourFocus strips only the tour hint from the URL",
  ).toBe(false);
}

export async function openMissionTicket(page: Page): Promise<void> {
  const { missionPath } = activeAssignment(page);
  await page.goto(missionPath);
  await expect(
    page.getByRole("heading", { level: 1, name: MISSION_SUBJECT }),
  ).toBeVisible();
}

export async function openTicketFromCustomerList(page: Page): Promise<void> {
  const { missionPath } = activeAssignment(page);
  if (new URL(page.url()).pathname === missionPath) {
    await expect(
      page.getByRole("heading", { level: 1, name: MISSION_SUBJECT }),
    ).toBeVisible();
    return;
  }
  const row = page
    .locator(`a[href^="${missionPath}"]`)
    .filter({ hasText: MISSION_SUBJECT })
    .first();
  await expect(row).toBeVisible();
  await row.click();
  await page.waitForURL((url) => url.pathname === missionPath);
  await expect(
    page.getByRole("heading", { level: 1, name: MISSION_SUBJECT }),
  ).toBeVisible();
}

export async function sendMayaReply(page: Page, body: string): Promise<void> {
  const composer = customerComposer(page);
  await expect(composer).toBeVisible();
  const textbox = composer.locator("textarea").first();
  await expect(textbox).toBeVisible();
  await textbox.fill(body);
  await composer.getByRole("button", { name: "Send reply" }).click();
  await expect(page.getByText(body, { exact: true }).first()).toBeVisible();
}

export async function assignJordanToSelf(page: Page): Promise<void> {
  const rail = page.locator("[data-ticket-rail]");
  await expect(rail).toBeVisible();
  await rail.getByRole("button", { name: "Change Assignee" }).click();
  const editor = page.locator('[data-rail-editor="assignee"]');
  await expect(editor).toBeVisible();
  await editor
    .locator("label[data-detail-choice]", { hasText: PERSONA_UI.agent.name })
    .click();
  await expect(
    page.locator("[data-assignee-control]").getByRole("status"),
  ).toHaveText(`Assigned to ${PERSONA_UI.agent.name}`);
}

function staffComposerStatus(page: Page): Locator {
  return page
    .locator("[data-reply-composer-live]")
    .locator('[role="status"][aria-live="polite"]')
    .first();
}

export async function sendJordanPublicReply(
  page: Page,
  body: string,
): Promise<void> {
  const composer = staffComposer(page);
  await expect(composer).toBeVisible();
  await page.getByRole("tab", { name: "Reply", exact: true }).click();
  await page.locator("#reply-body-public").fill(body);
  await page.getByRole("button", { name: "Send reply" }).click();
  await expect(staffComposerStatus(page)).toHaveText("Reply sent");
  await expect(page.getByText(body, { exact: true }).first()).toBeVisible();
}

export async function addJordanInternalNote(
  page: Page,
  body: string,
): Promise<void> {
  const composer = staffComposer(page);
  await expect(composer).toBeVisible();
  await page.getByRole("tab", { name: "Internal note" }).click();
  await page.locator("#reply-body-internal").fill(body);
  await page.getByRole("button", { name: "Send reply" }).click();
  await expect(staffComposerStatus(page)).toHaveText("Internal note added");
  await expect(
    page.locator('[data-message-entry][data-visibility="internal"]', {
      hasText: body,
    }),
  ).toHaveCount(1);
}

export async function expectGuideHeadingOrder(
  page: Page,
  h1Name: string,
  h2Name: string,
): Promise<void> {
  const h1 = page.getByRole("heading", { level: 1, name: h1Name });
  const h2 = page.getByRole("heading", { level: 2, name: h2Name });
  await expect(h1).toBeVisible();
  await expect(h2).toBeVisible();
  const order = await page.evaluate(
    ({ first, second }) => {
      const heading1 = [...document.querySelectorAll("h1")].find(
        (element) => element.textContent?.trim() === first,
      );
      const heading2 = [...document.querySelectorAll("h2")].find(
        (element) => element.textContent?.trim() === second,
      );
      if (!heading1 || !heading2) return { found: false, before: false };
      return {
        found: true,
        before: Boolean(
          heading1.compareDocumentPosition(heading2) &
          Node.DOCUMENT_POSITION_FOLLOWING,
        ),
      };
    },
    { first: h1Name, second: h2Name },
  );
  expect(order.found, "both headings exist").toBe(true);
  expect(order.before, "the page h1 precedes the guide h2").toBe(true);
}

export async function expectStep1Done(page: Page): Promise<void> {
  await expect(
    page.getByText(GUIDE.step1.label, { exact: true }),
  ).toBeVisible();
  await expect(
    page.getByRole("heading", { level: 2, name: GUIDE.step1.title }),
  ).toBeVisible();
  await expect(page.getByText(GUIDE.step1.body)).toBeVisible();
  await expect(actionLocator(page, GUIDE.step1.continueLabel)).toBeVisible();
  await expect(actionLocator(page, GUIDE.step1.skip)).toBeVisible();
}

export async function expectPreGuide(page: Page): Promise<void> {
  await expect(page.getByText(GUIDE.pre.label, { exact: true })).toBeVisible();
  await expect(
    page.getByRole("heading", { level: 2, name: GUIDE.pre.title }),
  ).toBeVisible();
  await expect(page.getByText(GUIDE.pre.body, { exact: true })).toBeVisible();
  await expect(actionLocator(page, GUIDE.skip)).toBeVisible();
  const replyLink = page.getByRole("link", {
    name: GUIDE.pre.replyAnchor,
    exact: true,
  });
  await expect(replyLink).toBeVisible();
  await expect(replyLink).toHaveAttribute("href", "#tour-reply");
  await expect(page.locator("#tour-reply")).toHaveCount(1);
  await expect(page.getByRole("button", { name: /^Continue as / })).toHaveCount(
    0,
  );
  await expect(page.getByRole("link", { name: /^Continue as / })).toHaveCount(
    0,
  );
}

export async function expectNoGuide(page: Page): Promise<void> {
  await expect(page.locator("#tk-tour-title, #tk-reveal-title")).toHaveCount(0);
}

async function expectChecklistRow(
  page: Page,
  label: string,
  status: string,
  done: boolean,
): Promise<void> {
  const item = page.locator("li", { hasText: label }).first();
  await expect(item).toBeVisible();
  await expect(item).toContainText(`${label} · ${status}`);
  await expect(item).toHaveAttribute("aria-label", `${label}: ${status}`);
  const icon = item.locator("svg");
  await expect(icon).toHaveCount(1);
  await expect(icon).toHaveClass(
    done ? /text-success/ : /text-on-surface-variant/,
  );
}

export type Step2ChecklistState = {
  blockedByMaya?: boolean;
  assigned: boolean;
  replied: "done" | "pending" | "waiting";
  noted: boolean;
  continueEnabled: boolean;
};

export async function expectStep2Checklist(
  page: Page,
  state: Step2ChecklistState,
): Promise<void> {
  const blocked = state.blockedByMaya === true;
  await expect(
    page.getByText(GUIDE.step2.label, { exact: true }),
  ).toBeVisible();
  await expect(
    page.getByRole("heading", {
      level: 2,
      name: blocked ? GUIDE.step2.blockedTitle : GUIDE.step2.title,
    }),
  ).toBeVisible();
  await expect(
    page.getByText(blocked ? GUIDE.step2.blockedBody : GUIDE.step2.body, {
      exact: true,
    }),
  ).toBeVisible();
  const statusLabel = (value: "done" | "pending" | "waiting") =>
    value === "done"
      ? GUIDE.step2.status.done
      : value === "waiting"
        ? GUIDE.step2.status.waitingForMaya
        : GUIDE.step2.status.pending;
  await expectChecklistRow(
    page,
    GUIDE.step2.checklist.assigned,
    statusLabel(state.assigned ? "done" : "pending"),
    state.assigned,
  );
  await expectChecklistRow(
    page,
    GUIDE.step2.checklist.replied,
    statusLabel(state.replied),
    state.replied === "done",
  );
  await expectChecklistRow(
    page,
    GUIDE.step2.checklist.noted,
    statusLabel(state.noted ? "done" : "pending"),
    state.noted,
  );
  const continueButton = await expectMissionSwitchForm(
    page,
    GUIDE.step2.continueLabel,
    "customer",
  );
  if (state.continueEnabled) {
    await expect(continueButton).toBeEnabled();
  } else {
    await expect(continueButton).toBeDisabled();
  }
  await expect(actionLocator(page, GUIDE.step2.skip)).toBeVisible();
}

export async function expectStep2Pending(page: Page): Promise<void> {
  await expectStep2Checklist(page, {
    assigned: false,
    replied: "pending",
    noted: false,
    continueEnabled: false,
  });
}

export async function expectStep2Blocked(page: Page): Promise<void> {
  await expectStep2Checklist(page, {
    blockedByMaya: true,
    assigned: false,
    replied: "waiting",
    noted: false,
    continueEnabled: true,
  });
}

export async function expectStep2Done(page: Page): Promise<void> {
  await expectStep2Checklist(page, {
    assigned: true,
    replied: "done",
    noted: true,
    continueEnabled: true,
  });
}

export async function expectStep2NotePending(page: Page): Promise<void> {
  await expectStep2Checklist(page, {
    assigned: true,
    replied: "done",
    noted: false,
    continueEnabled: false,
  });
}

export async function expectStep3Reveal(page: Page): Promise<void> {
  await expect(
    page.getByText(GUIDE.step3.kicker, { exact: true }),
  ).toBeVisible();
  await expect(
    page.getByRole("heading", { level: 2, name: GUIDE.step3.title }),
  ).toBeVisible();
  await expect(page.getByText(GUIDE.step3.body, { exact: true })).toBeVisible();
  await expect(
    page.getByText("Maya never receives Jordan's internal note."),
  ).toHaveCount(0);
  await expect(page.getByText(/the note you just saw/i)).toHaveCount(0);
  for (const [label, value] of GUIDE.step3.facts) {
    await expect(page.getByText(label, { exact: true })).toBeVisible();
    await expect(page.getByText(value, { exact: true })).toBeVisible();
  }
  for (const [label, href] of GUIDE.step3.links) {
    const link = page.getByRole("link", { name: new RegExp(`^${label}`) });
    await expect(link).toBeVisible();
    await expect(link).toHaveAttribute("href", href);
    expect(href).toContain("blob/eacc10c/");
  }
  const proofLinks = page.getByRole("link", {
    name: /See the RLS policy test|Read the visibility decision/,
  });
  await expect(proofLinks).toHaveCount(2);
  for (let index = 0; index < 2; index += 1) {
    await expect(proofLinks.nth(index)).not.toHaveAttribute(
      "href",
      /\/blob\/main\//,
    );
  }
  await expect(actionLocator(page, GUIDE.skip)).toBeVisible();
  const continueButton = await expectMissionSwitchForm(
    page,
    GUIDE.step3.continueLabel,
    "owner",
  );
  await expect(continueButton).toBeVisible();

  const body = page.getByText(GUIDE.step3.body, { exact: true });
  const order = await page.evaluate(
    ({ buttonText, bodyText }) => {
      const bodyNode = [...document.querySelectorAll("p")].find(
        (element) => element.textContent?.trim() === bodyText,
      );
      const button = [...document.querySelectorAll("button, a")].find(
        (element) => element.textContent?.trim() === buttonText,
      );
      if (!bodyNode || !button) return false;
      return Boolean(
        bodyNode.compareDocumentPosition(button) &
        Node.DOCUMENT_POSITION_FOLLOWING,
      );
    },
    { buttonText: GUIDE.step3.continueLabel, bodyText: GUIDE.step3.body },
  );
  expect(order, "Continue as Priya follows the explanation in DOM order").toBe(
    true,
  );
}

export async function expectStep4Guide(page: Page): Promise<void> {
  const { missionPath } = activeAssignment(page);
  await expect(
    page.getByText(GUIDE.step4.label, { exact: true }),
  ).toBeVisible();
  await expect(
    page.getByRole("heading", { level: 2, name: GUIDE.step4.title }),
  ).toBeVisible();
  await expect(page.getByText(GUIDE.step4.body, { exact: true })).toBeVisible();
  for (const [source, detail] of GUIDE.step4.evidence) {
    const row = page.locator("li", { hasText: source }).filter({
      hasText: detail,
    });
    await expect(row).toHaveCount(1);
    await expect(row).toContainText("Just now");
  }
  const openHistory = actionLocator(page, GUIDE.step4.openHistory);
  await expect(openHistory).toBeVisible();
  await expect(openHistory).toHaveAttribute("href", missionPath);
  await expect(actionLocator(page, GUIDE.step4.explore)).toBeVisible();
}

export async function expectStep4MissingNote(page: Page): Promise<void> {
  await expect(
    page.getByText(GUIDE.step4.nextLabel, { exact: true }),
  ).toBeVisible();
  await expect(
    page.getByRole("heading", { level: 2, name: GUIDE.step4.nextTitle }),
  ).toBeVisible();
  await expect(
    page.getByText(`${GUIDE.step4.nextBody} ${GUIDE.step4.missing.note}`, {
      exact: true,
    }),
  ).toBeVisible();
  const noteRow = page
    .locator("li", { hasText: GUIDE.step4.evidence[2][0] })
    .first();
  await expect(noteRow).toBeVisible();
  await expect(noteRow).toContainText(GUIDE.step4.notAdded);
  await expect(noteRow).toContainText(GUIDE.step4.pendingStatus);
  await expect(noteRow).not.toContainText(GUIDE.step4.evidence[2][1]);
  await expect(
    await expectMissionSwitchForm(page, GUIDE.step1.continueLabel, "agent"),
  ).toBeEnabled();
  await expect(actionLocator(page, GUIDE.step4.openHistory)).toBeVisible();
  await expect(actionLocator(page, GUIDE.step4.explore)).toBeVisible();
}

export async function expectStep4AwaitingMaya(page: Page): Promise<void> {
  await expect(
    page.getByText(GUIDE.step4.nextLabel, { exact: true }),
  ).toBeVisible();
  await expect(
    page.getByRole("heading", {
      level: 2,
      name: GUIDE.step4.awaitingMayaTitle,
    }),
  ).toBeVisible();
  await expect(
    page.getByText(GUIDE.step4.awaitingMayaBody, { exact: true }),
  ).toBeVisible();
  await expect(
    await expectMissionSwitchForm(page, GUIDE.step2.continueLabel, "customer"),
  ).toBeEnabled();
  await expect(actionLocator(page, GUIDE.step4.openHistory)).toBeVisible();
  await expect(actionLocator(page, GUIDE.step4.explore)).toBeVisible();
}

export async function expectTourFreeViaUi(
  page: Page,
  label: string,
): Promise<void> {
  const control = actionLocator(page, label);
  await expect(control).toBeVisible();
  await expect(control).toBeEnabled();
  await control.click();
  await expectNoGuide(page);
  await expectTourFreeCookie(page.context());
}

export async function expectResumeTourAvailable(page: Page): Promise<void> {
  const bar = page.getByRole("region", { name: "Live sandbox" });
  const resume = bar.getByRole("button", {
    name: GUIDE.resume,
    exact: true,
  });
  await expect(resume).toBeVisible();
  await expect(resume).toBeEnabled();
}

export async function expectNoResumeTour(page: Page): Promise<void> {
  const bar = page.getByRole("region", { name: "Live sandbox" });
  await expect(bar).toBeVisible();
  await expect(
    bar.getByRole("button", { name: GUIDE.resume, exact: true }),
  ).toHaveCount(0);
}

export async function resumeTourViaBar(page: Page): Promise<void> {
  const bar = page.getByRole("region", { name: "Live sandbox" });
  const resume = bar.getByRole("button", {
    name: GUIDE.resume,
    exact: true,
  });
  await expect(resume).toBeVisible();
  await resume.click();
  await expect
    .poll(async () => (await tourCookie(page.context()))?.value ?? null)
    .toBeNull();
}

export type RecoveryCopyKey = Exclude<keyof typeof GUIDE.recovery, "kicker">;

export async function expectRecoveryPanel(
  page: Page,
  reason: RecoveryCopyKey,
): Promise<Locator> {
  const copy = GUIDE.recovery[reason];
  const panel = page
    .locator('section[aria-labelledby="tk-recovery-title"]')
    .first();
  await expect(panel).toBeVisible();
  await expect(
    panel.getByText(GUIDE.recovery.kicker, { exact: true }),
  ).toBeVisible();
  await expect(
    panel.getByRole("heading", { level: 2, name: copy.title, exact: true }),
  ).toBeVisible();
  await expect(panel.getByText(copy.body, { exact: true })).toBeVisible();
  await expect(
    panel.getByRole("button", { name: "Reset demo", exact: true }),
  ).toBeVisible();
  await expect(
    panel.getByRole("button", { name: "Exit demo", exact: true }),
  ).toBeVisible();
  return panel;
}

export async function expectAxeAtBothWidths(page: Page): Promise<void> {
  for (const viewport of ["desktop", "phone"] as const) {
    await setShowcaseViewport(page, viewport);
    await settle(page);
    await expectNoBlockingAxe(page);
  }
}

export async function expectMinTouchTarget(
  locator: Locator,
  minimum = 44,
): Promise<void> {
  const measured = await box(locator);
  expect(measured.height).toBeGreaterThanOrEqual(minimum);
  expect(measured.width).toBeGreaterThanOrEqual(minimum);
}

export async function expectBackgroundInert(page: Page): Promise<void> {
  const bar = page.locator('[aria-label="Live sandbox"]');
  await expect(bar).toHaveCount(1);
  const state = await bar.evaluate((element) => ({
    inert: Boolean(element.closest("[inert]")),
    hidden: Boolean(element.closest('[aria-hidden="true"]')),
  }));
  expect(state.inert, "background is inert while a dialog is open").toBe(true);
  expect(state.hidden, "background is aria-hidden while a dialog is open").toBe(
    true,
  );
}

export async function openResetDialog(page: Page): Promise<Locator> {
  await page
    .getByRole("button", { name: "Reset demo", exact: true })
    .first()
    .click();
  const dialog = page.getByRole("alertdialog", {
    name: DIALOGS.reset.title,
  });
  await expect(dialog).toBeVisible();
  await expect(dialog).toContainText(DIALOGS.reset.body);
  await expectBackgroundInert(page);
  return dialog;
}

export async function confirmReset(page: Page): Promise<void> {
  const previousCookie = (await assignmentCookie(page.context()))?.value;
  const dialog = await openResetDialog(page);
  const resetResponse = page.waitForResponse((response) => {
    const url = new URL(response.url());
    return (
      url.pathname === "/api/demo/reset" &&
      response.request().method() === "POST"
    );
  });
  await dialog
    .getByRole("button", { name: DIALOGS.reset.confirm, exact: true })
    .click();
  const response = await resetResponse;
  expect([302, 303, 307]).toContain(response.status());
  expect(response.headers()["cache-control"] ?? "").toContain("no-store");
  const assignment = assignmentFromMissionRedirect(
    response.headers().location,
    "reset",
  );
  pageAssignments.set(page, assignment);
  await page.waitForURL((url) => url.pathname === assignment.missionPath);
  await expect(
    page.getByRole("heading", { level: 1, name: MISSION_SUBJECT }),
  ).toBeVisible();
  const nextCookie = (await assignmentCookie(page.context()))?.value;
  expect(nextCookie, "Reset issues a fresh assignment cookie").toBeDefined();
  expect(nextCookie).not.toBe(previousCookie);
  await expectNoTourCookie(page.context());
}

export async function openExitDialog(page: Page): Promise<Locator> {
  await page.getByRole("button", { name: "Exit demo", exact: true }).click();
  const dialog = page.getByRole("alertdialog", {
    name: DIALOGS.exit.title,
  });
  await expect(dialog).toBeVisible();
  await expectBackgroundInert(page);
  return dialog;
}

export async function confirmExit(page: Page): Promise<void> {
  const dialog = await openExitDialog(page);
  const confirm = dialog.getByRole("button", { name: /Exit/ });
  await expect(confirm).toBeVisible();
  await confirm.click();
  await page.waitForURL((url) => url.pathname === LOBBY_PATH);
  forgetAssignment(page);
  await expect(
    page.getByRole("heading", { level: 1, name: LOBBY.title }),
  ).toBeVisible();
  const cookie = await assignmentCookie(page.context());
  expect(cookie, "Exit clears the assignment cookie").toBeUndefined();
  await expectNoTourCookie(page.context());
}

// Local-only DB conveniences for controlled demo states and per-IP ledger
// hygiene. They load `.env.test` lazily and never run during `--list`.
let localEnvLoaded = false;

function loadLocalTestEnv(): void {
  if (localEnvLoaded) return;
  localEnvLoaded = true;
  if (!existsSync(".env.test")) return;
  const parsed = parseEnv(readFileSync(".env.test", "utf8"));
  for (const [key, value] of Object.entries(parsed)) {
    if (process.env[key] === undefined) process.env[key] = value;
  }
}

async function localDirectClient(): Promise<pg.Client | null> {
  loadLocalTestEnv();
  const connectionString = process.env.DIRECT_DATABASE_URL;
  if (!connectionString) return null;
  assertLocalValue("DIRECT_DATABASE_URL", connectionString);
  const client = new pg.Client({ connectionString });
  await client.connect();
  return client;
}

// The showcase suite starts/resets many local assignments from one loopback
// IP. Clearing the local issuance ledger keeps consecutive test runs within
// the per-IP cap; the global active cap is still exercised by real tests.
export async function clearDemoIssuanceLedger(): Promise<void> {
  const client = await localDirectClient();
  if (!client) return;
  try {
    await client.query("delete from private.demo_issuance");
  } catch (error) {
    if ((error as { code?: string }).code !== "42P01") throw error;
  } finally {
    await client.end();
  }
}

export async function closeMissionTicket(slug: string): Promise<void> {
  const client = await localDirectClient();
  if (!client) {
    throw new Error(
      "closeMissionTicket needs DIRECT_DATABASE_URL in .env.test",
    );
  }
  try {
    const result = await client.query(
      `update public.tickets t
          set status = 'closed',
              closed_at = now(),
              updated_at = now(),
              version = t.version + 1
         from public.organizations o
        where o.id = t.organization_id
          and o.slug = $1
          and t.number = $2`,
      [slug, DEMO_MISSION_TICKET.number],
    );
    expect(result.rowCount, "the mission ticket is closed").toBe(1);
  } finally {
    await client.end();
  }
}

export async function expireActiveDemoAssignments(): Promise<void> {
  const client = await localDirectClient();
  if (!client) {
    throw new Error(
      "expireActiveDemoAssignments needs DIRECT_DATABASE_URL in .env.test",
    );
  }
  try {
    await client.query(
      `update private.demo_assignments
          set expires_at = now() - interval '1 minute',
              idle_expires_at = now() - interval '1 minute'
        where state = 'active'`,
    );
  } finally {
    await client.end();
  }
}

export async function cleanupContextAssignment(
  context: BrowserContext,
): Promise<void> {
  if (!(await assignmentCookie(context))) return;
  try {
    await context.request.post("/api/demo/exit", {
      headers: demoOriginHeaders(),
      maxRedirects: 0,
      failOnStatusCode: false,
    });
  } catch {
    // Best effort: TTL/sweep owns anything an exit request cannot release.
  }
  await clearDemoIssuanceLedger();
}

export async function createApiAssignment(
  context: APIRequestContext,
): Promise<{ status: number; headers: Record<string, string> }> {
  const response = await context.post("/api/demo/start", {
    headers: demoOriginHeaders(),
    maxRedirects: 0,
    failOnStatusCode: false,
  });
  return { status: response.status(), headers: response.headers() };
}

export async function exitApiAssignment(
  context: APIRequestContext,
): Promise<void> {
  await context.post("/api/demo/exit", {
    headers: demoOriginHeaders(),
    maxRedirects: 0,
    failOnStatusCode: false,
  });
}

// Auto cleanup releases this page's demo assignment and clears the local
// issuance ledger around every showcase test. Tests that open extra browser
// contexts call cleanupContextAssignment in a finally block.
export const test = base.extend<{ showcaseCleanup: boolean }>({
  showcaseCleanup: [
    async ({ page }, use) => {
      await clearDemoIssuanceLedger();
      await use(true);
      await cleanupContextAssignment(page.context());
      await clearDemoIssuanceLedger();
    },
    { auto: true },
  ],
});

export { expect };
