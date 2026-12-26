import { createElement, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  isDemoEnabled: vi.fn(),
  isDemoUploadsEnabled: vi.fn(),
  getDemoTourContext: vi.fn(),
  requireCustomerPage: vi.fn(),
  requireTicketPage: vi.fn(),
  requireOrganizationPage: vi.fn(),
  getTicketDetail: vi.fn(),
  getStaffTicketDetail: vi.fn(),
  listAssignableStaff: vi.fn(),
  listPublicMessages: vi.fn(),
  listThreadMessages: vi.fn(),
  listTicketEvents: vi.fn(),
  getDashboardSnapshotForClaims: vi.fn(),
  getTicketCountsRevisionForClaims: vi.fn(),
  notFound: vi.fn(),
  redirect: vi.fn(),
  setDemoTourModeAction: vi.fn(),
}));

vi.mock("next/navigation", () => ({
  notFound: mocks.notFound,
  redirect: mocks.redirect,
  usePathname: () => "/o/harbour-supply/tickets/1046",
}));

vi.mock("@/lib/demo/config", () => ({
  isDemoEnabled: mocks.isDemoEnabled,
  isDemoUploadsEnabled: mocks.isDemoUploadsEnabled,
}));

vi.mock("@/features/demo/server/tour-snapshot", () => ({
  getDemoTourContext: mocks.getDemoTourContext,
}));

vi.mock("@/features/demo/server/tour-actions", () => ({
  setDemoTourModeAction: mocks.setDemoTourModeAction,
}));

vi.mock("@/features/demo/components/tour-focus", async () => {
  const { createElement: element } = await import("react");
  return {
    TourFocus: (props: { targetId: string }) =>
      element("span", { "data-tour-focus": props.targetId }),
  };
});

vi.mock("@/app/o/[orgSlug]/tickets/require-customer", () => ({
  requireCustomerPage: mocks.requireCustomerPage,
}));

vi.mock("@/app/o/[orgSlug]/tickets/require-ticket-page", () => ({
  requireTicketPage: mocks.requireTicketPage,
}));

vi.mock("@/app/o/[orgSlug]/require-organization-page", () => ({
  requireOrganizationPage: mocks.requireOrganizationPage,
}));

vi.mock("@/features/tickets/queries", () => ({
  getTicketDetail: mocks.getTicketDetail,
  getStaffTicketDetail: mocks.getStaffTicketDetail,
  listAssignableStaff: mocks.listAssignableStaff,
}));

vi.mock("@/features/conversations/queries", () => ({
  listPublicMessages: mocks.listPublicMessages,
  listThreadMessages: mocks.listThreadMessages,
}));

vi.mock("@/features/audit/queries", () => ({
  listTicketEvents: mocks.listTicketEvents,
}));

vi.mock("@/features/dashboard/queries", () => ({
  getDashboardSnapshotForClaims: mocks.getDashboardSnapshotForClaims,
  getTicketCountsRevisionForClaims: mocks.getTicketCountsRevisionForClaims,
}));

vi.mock("@/features/tickets/components/create-ticket-form", async () => {
  const { createElement: element } = await import("react");
  return {
    CreateTicketForm: (props: {
      attachmentsOff?: boolean;
      attachmentsOffLabel?: string;
    }) =>
      element("div", {
        "data-create-form": "",
        "data-attachments-off": String(props.attachmentsOff),
        "data-attachments-label": props.attachmentsOffLabel ?? "",
      }),
  };
});

vi.mock("@/features/tickets/components/request-composer-live", async () => {
  const { createElement: element } = await import("react");
  return {
    RequestComposerLive: (props: {
      attachmentsOff?: boolean;
      attachmentsOffLabel?: string;
      sendVariant?: "default" | "secondary";
    }) =>
      element("div", {
        "data-request-composer": "",
        "data-attachments-off": String(props.attachmentsOff),
        "data-attachments-label": props.attachmentsOffLabel ?? "",
        "data-send-variant": props.sendVariant ?? "default",
      }),
  };
});

vi.mock("@/features/conversations/components/reply-composer-live", async () => {
  const { createElement: element } = await import("react");
  return {
    ReplyComposerLive: (props: {
      attachmentsOff?: boolean;
      attachmentsOffLabel?: string;
      sendVariant?: "default" | "secondary";
    }) =>
      element("div", {
        "data-reply-composer": "",
        "data-attachments-off": String(props.attachmentsOff),
        "data-attachments-label": props.attachmentsOffLabel ?? "",
        "data-send-variant": props.sendVariant ?? "default",
      }),
  };
});

vi.mock("@/features/tickets/components/ticket-head", async () => {
  const { createElement: element } = await import("react");
  return {
    TicketHead: (props: { ticket: { subject: string } }) =>
      element("h1", null, props.ticket.subject),
  };
});

vi.mock("@/features/conversations/components/staff-ticket-head", async () => {
  const { createElement: element } = await import("react");
  return {
    StaffTicketHead: (props: { ticket: { subject: string } }) =>
      element("h1", null, props.ticket.subject),
  };
});

vi.mock("@/features/conversations/components/ticket-details", async () => {
  const { createElement: element } = await import("react");
  return {
    TicketSummary: () => null,
    TicketRail: () => null,
    TicketDetailsAction: () => null,
  };
});

vi.mock("@/features/tickets/components/back-to-requests", () => ({
  BackToRequests: () => null,
}));
vi.mock("@/features/tickets/components/customer-thread", () => ({
  CustomerThread: () => null,
}));
vi.mock("@/features/conversations/components/staff-thread", () => ({
  StaffThread: () => null,
}));
vi.mock("@/features/conversations/components/staff-closed-notice-live", () => ({
  StaffClosedNoticeLive: ({ children }: { children?: ReactNode }) =>
    createElement("div", null, children),
}));
vi.mock("@/features/conversations/components/staff-ticket-failure", () => ({
  StaffTicketFailure: () => null,
}));
vi.mock(
  "@/features/conversations/components/staff-change-status-trigger",
  () => ({
    StaffChangeStatusTrigger: () => null,
  }),
);
vi.mock("@/features/conversations/components/status-action-live", () => ({
  StatusActionLive: () => null,
}));
vi.mock("@/features/tickets/components/request-closed-notice", () => ({
  RequestClosedNotice: () => null,
}));
vi.mock("@/features/tickets/components/resolved-warning", () => ({
  ResolvedWarning: () => null,
}));
vi.mock("@/features/tickets/components/request-detail-failure", () => ({
  RequestDetailFailure: () => null,
}));
vi.mock("@/features/tickets/components/request-head", () => ({
  RequestHead: () => createElement("h1", null, "New request"),
}));
vi.mock("@/lib/drafts/clear-ticket-drafts", () => ({
  ClearTicketDrafts: () => null,
}));

vi.mock("@/features/dashboard/components/counts-freshness", () => ({
  CountsFreshness: ({ children }: { children?: ReactNode }) =>
    createElement("div", null, children),
}));
vi.mock("@/features/dashboard/components/dashboard-counts", () => ({
  DashboardCounts: () => createElement("div", { "data-counts": "" }),
  DashboardZeroTickets: () => null,
}));
vi.mock("@/features/dashboard/components/dashboard-failure", () => ({
  DashboardFailure: () => null,
}));
vi.mock("@/features/dashboard/components/dashboard-loading", () => ({
  DashboardLoading: () => null,
}));
vi.mock("@/features/dashboard/components/dashboard-queues", () => ({
  DashboardQueues: () => null,
}));

import TicketDetailPage from "@/app/o/[orgSlug]/tickets/[ticketNumber]/page";
import NewTicketPage from "@/app/o/[orgSlug]/tickets/new/page";
import DashboardPage from "@/app/o/[orgSlug]/page";
import {
  buildTourSnapshot,
  type GuideEvent,
  type GuideThreadMessage,
  type TourSnapshot,
} from "@/features/demo/components/guide-state";
import type { DemoPersonaKey } from "@/features/demo/domain";
import type { DemoTourContext } from "@/features/demo/server/tour-snapshot";

const ORG = { id: "org-1", name: "Harbour Supply", slug: "harbour-supply" };
const ASSIGNMENT = {
  assignmentId: "assignment-1",
  organizationId: "org-1",
  organizationSlug: "harbour-supply",
  personaUserIds: {
    customer: "maya-id",
    agent: "jordan-id",
    owner: "priya-id",
  },
  idleExpiresAt: "2099-01-01T09:00:00.000Z",
  expiresAt: "2099-01-01T10:00:00.000Z",
};

const mayaSeed = {
  id: "m1",
  body: "We were promised a refund on the February invoice but it is still missing from the total.",
  createdAt: "2026-12-23T10:15:00.000Z",
  visibility: "public",
  author: { displayName: "Maya Chen", isDeleted: false },
  attachments: [],
};
const jordanSeed = {
  id: "m2",
  body: "Thanks Maya. I can see the refund was approved, so I am checking why it has not reached the February invoice yet.",
  createdAt: "2026-12-24T14:40:00.000Z",
  visibility: "public",
  author: { displayName: "Jordan Blake", isDeleted: false },
  attachments: [],
};
const mayaReply = {
  ...mayaSeed,
  id: "m3",
  body: "Thanks, Jordan. Could you send me the refund reference?",
  createdAt: "2026-12-25T20:18:00.000Z",
};
const jordanReply = {
  ...jordanSeed,
  id: "m4",
  body: "Finance confirmed the refund was issued on 18 February.",
  createdAt: "2026-12-25T20:20:00.000Z",
};
const jordanNote = {
  ...jordanSeed,
  id: "m5",
  visibility: "internal",
  body: "FINANCE-INTERNAL-7Q2Z: acquirer reference missing.",
  createdAt: "2026-12-25T20:21:00.000Z",
};
const assignmentEvent = {
  id: "e1",
  eventType: "ticket.assigned",
  actor: { kind: "user", name: "Jordan Blake" },
  fromStatus: null,
  toStatus: null,
  fromPriority: null,
  toPriority: null,
  assigneeNames: {
    from: null,
    to: { kind: "user", name: "Jordan Blake" },
  },
  createdAt: "2026-12-25T20:19:00.000Z",
};

function toGuideMessages(messages: unknown[]): GuideThreadMessage[] {
  return messages.map((entry) => {
    const message = entry as {
      id: string;
      createdAt: string;
      visibility?: string;
      author: { displayName: string; isDeleted?: boolean };
    };
    return {
      id: message.id,
      createdAt: message.createdAt,
      visibility: message.visibility ?? "public",
      author: message.author,
    };
  });
}

function toGuideEvents(events: unknown[]): GuideEvent[] {
  return events as GuideEvent[];
}

function ticketSnapshot(input: {
  persona: DemoPersonaKey;
  messages?: unknown[] | null;
  events?: unknown[] | null;
  missionTicket?: {
    number: number;
    status: string;
    composerAvailable: boolean;
  } | null;
  tourFree?: boolean;
  access?: "ok" | "membership_lost" | "role_lost";
}): TourSnapshot {
  return buildTourSnapshot({
    persona: input.persona,
    assignmentStatus: "active",
    tourFree: input.tourFree ?? false,
    access: input.access ?? "ok",
    route: { kind: "ticket", ticketNumber: 1046 },
    missionTicket:
      input.missionTicket === undefined
        ? { number: 1046, status: "open", composerAvailable: true }
        : input.missionTicket,
    messages:
      input.messages === null
        ? null
        : toGuideMessages(input.messages ?? [mayaSeed, jordanSeed]),
    events: input.events === null ? null : toGuideEvents(input.events ?? []),
  });
}

function ownerSnapshot(
  input: {
    messages?: unknown[] | null;
    events?: unknown[] | null;
    missionTicket?: {
      number: number;
      status: string;
      composerAvailable: boolean;
    } | null;
    tourFree?: boolean;
    access?: "ok" | "membership_lost" | "role_lost";
  } = {},
): TourSnapshot {
  return buildTourSnapshot({
    persona: "owner",
    assignmentStatus: "active",
    tourFree: input.tourFree ?? false,
    access: input.access ?? "ok",
    route: { kind: "dashboard" },
    missionTicket:
      input.missionTicket === undefined
        ? { number: 1046, status: "open", composerAvailable: true }
        : input.missionTicket,
    messages:
      input.messages === null
        ? null
        : toGuideMessages(
            input.messages ?? [
              mayaSeed,
              jordanSeed,
              mayaReply,
              jordanReply,
              jordanNote,
            ],
          ),
    events:
      input.events === null
        ? null
        : toGuideEvents(input.events ?? [assignmentEvent]),
  });
}

function makeContext(
  overrides: Partial<DemoTourContext> & {
    persona?: DemoPersonaKey | null;
    snapshot?: TourSnapshot | null;
  } = {},
): DemoTourContext {
  return {
    demo: { status: "active", assignment: ASSIGNMENT },
    assignment: ASSIGNMENT,
    persona: "customer",
    snapshot: ticketSnapshot({ persona: "customer" }),
    tourCookieFree: false,
    canResume: false,
    remainingSeconds: 321,
    ...overrides,
  };
}

function customerTicketDetail() {
  return {
    id: "ticket-1",
    number: 1046,
    subject: "Refund missing from February invoice",
    status: "open",
    version: 1,
    createdAt: "2026-12-23T10:15:00.000Z",
    updatedAt: "2026-12-23T10:15:00.000Z",
  };
}

function staffTicketDetail() {
  return {
    ...customerTicketDetail(),
    priority: "normal",
    requester: {
      displayName: "Maya Chen",
      isDeleted: false,
      requestCount: 10,
    },
    assignee: { userId: "jordan-id", displayName: "Jordan Blake" },
  };
}

type TicketRenderOptions = {
  search?: Record<string, string | string[] | undefined>;
  messages?: unknown[];
  thread?: unknown[];
  events?: unknown[];
  tour?: Partial<DemoTourContext>;
  missingDetail?: boolean;
};

async function renderTicket(
  role: "customer" | "agent",
  options: TicketRenderOptions = {},
) {
  mocks.requireTicketPage.mockResolvedValue({
    claims: { sub: role === "customer" ? "maya-id" : "jordan-id" },
    organization: ORG,
    role,
  });
  mocks.getTicketDetail.mockResolvedValue(
    options.missingDetail ? null : customerTicketDetail(),
  );
  mocks.getStaffTicketDetail.mockResolvedValue(
    options.missingDetail ? null : staffTicketDetail(),
  );
  mocks.listAssignableStaff.mockResolvedValue([]);
  const messages = options.messages ?? [mayaSeed, jordanSeed];
  const thread = options.thread ?? [mayaSeed, jordanSeed];
  mocks.listPublicMessages.mockResolvedValue({
    messages,
    hasMore: false,
    nextCursor: null,
  });
  mocks.listThreadMessages.mockResolvedValue({
    messages: thread,
    hasMore: false,
    nextCursor: null,
  });
  mocks.listTicketEvents.mockResolvedValue(options.events ?? []);
  const persona = role === "customer" ? "customer" : "agent";
  mocks.getDemoTourContext.mockResolvedValue(
    makeContext({
      persona,
      snapshot:
        role === "customer"
          ? ticketSnapshot({ persona, messages })
          : ticketSnapshot({
              persona,
              messages: thread,
              events: options.events ?? [],
            }),
      ...(options.tour ?? {}),
    }),
  );
  const element = await TicketDetailPage({
    params: Promise.resolve({
      orgSlug: "harbour-supply",
      ticketNumber: "1046",
    }),
    searchParams: Promise.resolve(options.search ?? {}),
  });
  return renderToStaticMarkup(element);
}

type DashboardRenderOptions = {
  search?: Record<string, string | string[] | undefined>;
  snapshot?: TourSnapshot | null;
  tour?: Partial<DemoTourContext>;
};

async function renderDashboard(options: DashboardRenderOptions = {}) {
  mocks.requireOrganizationPage.mockResolvedValue({
    claims: { sub: "priya-id" },
    organization: ORG,
    role: "owner",
  });
  mocks.getDashboardSnapshotForClaims.mockResolvedValue({
    counts: { total: 10 },
    queues: { assigned: [], unassigned: [] },
    revision: "rev",
    updatedAt: new Date().toISOString(),
  });
  mocks.getTicketCountsRevisionForClaims.mockResolvedValue({
    revision: "rev",
    updatedAt: new Date().toISOString(),
  });
  mocks.getDemoTourContext.mockResolvedValue(
    makeContext({
      persona: "owner",
      snapshot: ownerSnapshot(),
      ...(options.tour ?? {}),
      ...(options.snapshot !== undefined ? { snapshot: options.snapshot } : {}),
    }),
  );
  return renderToStaticMarkup(
    await DashboardPage({
      params: Promise.resolve({ orgSlug: "harbour-supply" }),
      searchParams: Promise.resolve(options.search ?? {}),
    }),
  );
}

beforeEach(() => {
  vi.clearAllMocks();
  mocks.notFound.mockImplementation(() => {
    throw new Error("notFound");
  });
  mocks.redirect.mockImplementation((url: string) => {
    throw new Error(`redirect:${url}`);
  });
  mocks.isDemoEnabled.mockReturnValue(true);
  mocks.isDemoUploadsEnabled.mockReturnValue(false);
  mocks.getDemoTourContext.mockResolvedValue(makeContext());
  mocks.requireCustomerPage.mockResolvedValue({
    claims: { sub: "maya-id" },
    organization: ORG,
  });
});

describe("upload-off page wiring", () => {
  it("passes attachmentsOff and the catalog helper to the customer composer", async () => {
    const html = await renderTicket("customer");
    expect(html).toContain("data-request-composer");
    expect(html).toContain('data-attachments-off="true"');
    expect(html).toContain(
      'data-attachments-label="Attachments are off in the demo."',
    );
  });

  it("passes attachmentsOff and the catalog helper to the staff composer", async () => {
    const html = await renderTicket("agent");
    expect(html).toContain("data-reply-composer");
    expect(html).toContain('data-attachments-off="true"');
    expect(html).toContain(
      'data-attachments-label="Attachments are off in the demo."',
    );
  });

  it("leaves normal mode uploads enabled", async () => {
    mocks.isDemoEnabled.mockReturnValue(false);
    const html = await renderTicket("customer");
    expect(html).toContain('data-attachments-off="false"');
  });

  it("forwards the upload-off props on the new-request page", async () => {
    const html = renderToStaticMarkup(
      await NewTicketPage({
        params: Promise.resolve({ orgSlug: "harbour-supply" }),
        searchParams: Promise.resolve({}),
      }),
    );
    expect(html).toContain("data-create-form");
    expect(html).toContain('data-attachments-off="true"');
    expect(html).toContain(
      'data-attachments-label="Attachments are off in the demo."',
    );

    mocks.isDemoEnabled.mockReturnValue(false);
    const normal = renderToStaticMarkup(
      await NewTicketPage({
        params: Promise.resolve({ orgSlug: "harbour-supply" }),
        searchParams: Promise.resolve({}),
      }),
    );
    expect(normal).toContain('data-attachments-off="false"');
  });
});

describe("inline guide page wiring", () => {
  it("shows the PRE guide after the h1 with the reply anchor and composer id", async () => {
    const html = await renderTicket("customer", {
      messages: [mayaSeed, jordanSeed],
    });

    expect(html).toMatch(/<h1>Refund missing from February invoice<\/h1>/);
    expect(html).toContain('data-step="1"');
    expect(html).toContain("Step 1 of 4 · Your turn");
    expect(html).toContain("Your turn");
    expect(html).toContain('href="#tour-reply"');
    expect(html).toContain("Reply below");
    expect(html).toContain('<div id="tour-reply"');
    expect(html).toContain('data-send-variant="default"');
    expect(html.indexOf("<h1>")).toBeLessThan(html.indexOf("Your turn"));
    expect(html).not.toMatch(/\border-\d/);
    expect(mocks.listThreadMessages).not.toHaveBeenCalled();
  });

  it("shows step 1 on Maya's ticket after her reply and never queries internal notes", async () => {
    const html = await renderTicket("customer", {
      messages: [mayaSeed, jordanSeed, mayaReply],
    });

    expect(html).toMatch(/<h1>Refund missing from February invoice<\/h1>/);
    expect(html).toContain("Step 1 of 4 · Done");
    expect(html).toContain("Maya&#x27;s reply is in");
    expect(html).toContain("Continue as Jordan");
    expect(html).toContain('data-send-variant="secondary"');
    expect(html.indexOf("<h1>")).toBeLessThan(
      html.indexOf("Maya&#x27;s reply is in"),
    );
    expect(html).not.toMatch(/\border-\d/);
    expect(html).not.toContain("h-[calc(100svh-3.5rem)]");
    expect(html).toContain("[&amp;_[data-customer-thread]]:flex-none");
    expect(html).toContain("[&amp;_[data-customer-thread]]:overflow-visible");
    expect(mocks.listThreadMessages).not.toHaveBeenCalled();
  });

  it("shows the RevealCard instead of step 1 after Jordan's public reply", async () => {
    const html = await renderTicket("customer", {
      messages: [mayaSeed, jordanSeed, mayaReply, jordanReply],
    });

    expect(html).toContain("What just happened · Step 3 of 4");
    expect(html).toContain("Maya can&#x27;t receive internal notes.");
    expect(html).toContain("Continue as Priya");
    expect(html).toContain('data-send-variant="secondary"');
    expect(html).not.toContain("Maya&#x27;s reply is in");
    expect(html).not.toContain("FINANCE-INTERNAL-7Q2Z");
    expect(html).not.toContain('data-visibility="internal"');
    expect(html).not.toContain("h-[calc(100svh-3.5rem)]");
    expect(html).not.toMatch(/\border-\d/);
    expect(html.indexOf("<h1>")).toBeLessThan(
      html.indexOf("Maya can&#x27;t receive internal notes."),
    );
    expect(mocks.listThreadMessages).not.toHaveBeenCalled();
  });

  it("hides the guide on ?tour=free", async () => {
    const html = await renderTicket("customer", {
      search: { tour: "free" },
      messages: [mayaSeed, jordanSeed, mayaReply],
    });
    expect(html).not.toContain("Maya&#x27;s reply is in");
    expect(html).not.toContain("Step 1 of 4 · Done");
    expect(html).toContain("data-request-composer");
    expect(html).toContain('data-send-variant="default"');
  });

  it("shows step 2 on Jordan's ticket after assignment, public reply and internal note", async () => {
    const html = await renderTicket("agent", {
      thread: [mayaSeed, jordanSeed, mayaReply, jordanReply, jordanNote],
      events: [assignmentEvent],
    });

    expect(html).toContain('data-step="2"');
    expect(html).toContain("Step 2 of 4");
    expect(html).toContain("Answer as support");
    expect(html).toContain("Continue as Maya");
    expect(html).toContain("Assigned to yourself · Done");
    expect(html).toContain("Replied publicly to Maya · Done");
    expect(html).toContain("Added an internal note · Done");
    expect(html).toContain('data-send-variant="secondary"');
    expect(html.indexOf("<h1>")).toBeLessThan(
      html.indexOf("Answer as support"),
    );
    expect(html).not.toContain("h-[calc(100svh-3.5rem)]");
    expect(html).not.toMatch(/\border-\d/);
    expect(html).toContain("[&amp;_[data-staff-thread]]:flex-none");
    expect(html).toContain("[&amp;_[data-staff-thread]]:overflow-visible");
  });

  it("shows pending step 2 guidance when Jordan has not finished the checklist", async () => {
    const html = await renderTicket("agent", {
      thread: [mayaSeed, jordanSeed],
      events: [],
    });

    expect(html).toContain("Maya needs to reply first");
    expect(html).toContain("Assigned to yourself · Pending");
    expect(html).toContain(
      "Replied publicly to Maya · Waiting for Maya&#x27;s tour reply",
    );
    expect(html).toContain("Added an internal note · Pending");
    expect(html).toContain('data-send-variant="secondary"');
  });

  it("keeps the composer primary on disabled step 2 while the checklist is incomplete", async () => {
    const html = await renderTicket("agent", {
      thread: [mayaSeed, jordanSeed, mayaReply],
      events: [],
    });

    expect(html).toContain("Answer as support");
    expect(html).toContain("Assigned to yourself · Pending");
    expect(html).toContain("Replied publicly to Maya · Pending");
    expect(html).toContain("Added an internal note · Pending");
    expect(html).toMatch(
      /<button[^>]*disabled=""[^>]*>Continue as Maya<\/button>/,
    );
    expect(html).toContain('data-send-variant="default"');
  });

  it("keeps the composer primary when no guide or recovery panel owns the primary", async () => {
    const noGuide = await renderTicket("agent", { tour: { snapshot: null } });
    expect(noGuide).toContain('data-send-variant="default"');

    const recovery = await renderTicket("agent", {
      tour: {
        snapshot: ticketSnapshot({
          persona: "agent",
          missionTicket: {
            number: 1046,
            status: "open",
            composerAvailable: false,
          },
        }),
      },
    });
    expect(recovery).toContain('data-send-variant="default"');
  });

  it("renders TourFocus for ?tour=continue on the guide heading and not on ordinary loads", async () => {
    const withFocus = await renderTicket("customer", {
      search: { tour: "continue" },
      messages: [mayaSeed, jordanSeed, mayaReply],
    });
    expect(withFocus).toContain('data-tour-focus="tk-tour-title"');

    const revealFocus = await renderTicket("customer", {
      search: { tour: "continue" },
      messages: [mayaSeed, jordanSeed, mayaReply, jordanReply],
    });
    expect(revealFocus).toContain('data-tour-focus="tk-reveal-title"');

    const withoutFocus = await renderTicket("customer", {
      messages: [mayaSeed, jordanSeed, mayaReply],
    });
    expect(withoutFocus).not.toContain("data-tour-focus");

    const escaped = await renderTicket("customer", {
      search: { tour: "continue" },
      messages: [mayaSeed, jordanSeed, mayaReply],
      tour: {
        snapshot: ticketSnapshot({
          persona: "customer",
          messages: [mayaSeed, jordanSeed, mayaReply],
          tourFree: true,
        }),
      },
    });
    expect(escaped).not.toContain("data-tour-focus");
  });

  it("renders recovery after the ticket h1 for closed and composer-unavailable tickets and hides it on ?tour=free", async () => {
    const closed = await renderTicket("customer", {
      tour: {
        snapshot: ticketSnapshot({
          persona: "customer",
          missionTicket: {
            number: 1046,
            status: "closed",
            composerAvailable: false,
          },
        }),
      },
    });
    expect(closed).toContain("This ticket is closed.");
    expect(closed).toContain("Reset demo");
    expect(closed.indexOf("<h1>")).toBeLessThan(
      closed.indexOf("This ticket is closed."),
    );
    expect(closed).not.toContain("Step 1 of 4");

    const composer = await renderTicket("agent", {
      tour: {
        snapshot: ticketSnapshot({
          persona: "agent",
          missionTicket: {
            number: 1046,
            status: "open",
            composerAvailable: false,
          },
        }),
      },
    });
    expect(composer).toContain("You can&#x27;t reply on this ticket.");
    expect(composer.indexOf("<h1>")).toBeLessThan(
      composer.indexOf("You can&#x27;t reply on this ticket."),
    );

    const free = await renderTicket("customer", {
      search: { tour: "free" },
      tour: {
        snapshot: ticketSnapshot({
          persona: "customer",
          missionTicket: {
            number: 1046,
            status: "closed",
            composerAvailable: false,
          },
        }),
      },
    });
    expect(free).not.toContain("This ticket is closed.");
    expect(free).toContain("data-request-composer");
  });

  it("renders the missing-ticket recovery surface with an h1 instead of notFound for the mission ticket", async () => {
    const missingSnapshot = ticketSnapshot({
      persona: "customer",
      missionTicket: null,
    });
    const html = await renderTicket("customer", {
      missingDetail: true,
      tour: { snapshot: missingSnapshot },
    });
    expect(html).toMatch(/<h1[^>]*>TCK-1046<\/h1>/);
    expect(html).toContain("This ticket is missing.");
    expect(html).toContain("Reset demo");
    expect(html.indexOf("<h1>")).toBeLessThan(
      html.indexOf("This ticket is missing."),
    );
    expect(mocks.notFound).not.toHaveBeenCalled();

    await expect(
      renderTicket("customer", {
        search: { tour: "free" },
        missingDetail: true,
        tour: { snapshot: missingSnapshot },
      }),
    ).rejects.toThrow("notFound");
  });

  it("shows step 4 owner evidence on the dashboard after the header and hides it on ?tour=free", async () => {
    const html = await renderDashboard();

    expect(html).toContain('data-step="4"');
    expect(html).toContain("Step 4 of 4");
    expect(html).toContain("Priya sees the whole record");
    expect(html).toContain("Open ticket history");
    expect(html).toContain("Explore freely");
    expect(html).toContain('href="/o/harbour-supply/tickets/1046"');
    expect(html).not.toContain("?tour=free");
    expect(html).not.toMatch(/\border-\d/);
    expect(html.indexOf("<h1")).toBeLessThan(
      html.indexOf("Priya sees the whole record"),
    );

    const free = await renderDashboard({ search: { tour: "free" } });
    expect(free).not.toContain("Priya sees the whole record");
  });

  it("shows the owner missing-evidence next step and awaiting-Maya copy from the snapshot", async () => {
    const missingNote = await renderDashboard({
      snapshot: ownerSnapshot({
        messages: [mayaSeed, jordanSeed, mayaReply, jordanReply],
      }),
    });
    expect(missingNote).toContain("Step 4 of 4 · Next step");
    expect(missingNote).toContain("One record is still missing");
    expect(missingNote).toContain(
      "Add Jordan&#x27;s internal note to complete the receipt.",
    );
    expect(missingNote).toContain("Continue as Jordan");

    const awaitingMaya = await renderDashboard({
      snapshot: ownerSnapshot({
        messages: [mayaSeed, jordanSeed],
        events: [],
      }),
    });
    expect(awaitingMaya).toContain("Start with Maya&#x27;s reply");
    expect(awaitingMaya).toContain("Continue as Maya");
  });

  it("renders owner recovery after the PageHeader h1 for a missing mission ticket and TourFocus on ?tour=continue", async () => {
    const missing = await renderDashboard({
      snapshot: ownerSnapshot({ missionTicket: null }),
    });
    expect(missing).toContain("This ticket is missing.");
    expect(missing).toContain("Reset demo");
    expect(missing.indexOf("<h1")).toBeLessThan(
      missing.indexOf("This ticket is missing."),
    );

    const free = await renderDashboard({
      search: { tour: "free" },
      snapshot: ownerSnapshot({ missionTicket: null }),
    });
    expect(free).not.toContain("This ticket is missing.");

    const focused = await renderDashboard({
      search: { tour: "continue" },
    });
    expect(focused).toContain('data-tour-focus="tk-tour-title"');
  });
});
