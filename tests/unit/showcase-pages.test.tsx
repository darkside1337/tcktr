import { createElement, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  isDemoEnabled: vi.fn(),
  isDemoUploadsEnabled: vi.fn(),
  getDemoRequestContext: vi.fn(),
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
  getStaffTicketDetailForGuide: vi.fn(),
  ownerListThreadMessages: vi.fn(),
  ownerListTicketEvents: vi.fn(),
  notFound: vi.fn(),
  redirect: vi.fn(),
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

vi.mock("@/features/demo/server/guard", () => ({
  getDemoRequestContext: mocks.getDemoRequestContext,
}));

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

vi.mock("@/features/demo/components/owner-guide", () => ({
  loadOwnerMissionEvidence: vi.fn().mockResolvedValue(true),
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
    }) =>
      element("div", {
        "data-request-composer": "",
        "data-attachments-off": String(props.attachmentsOff),
        "data-attachments-label": props.attachmentsOffLabel ?? "",
      }),
  };
});

vi.mock("@/features/conversations/components/reply-composer-live", async () => {
  const { createElement: element } = await import("react");
  return {
    ReplyComposerLive: (props: {
      attachmentsOff?: boolean;
      attachmentsOffLabel?: string;
    }) =>
      element("div", {
        "data-reply-composer": "",
        "data-attachments-off": String(props.attachmentsOff),
        "data-attachments-label": props.attachmentsOffLabel ?? "",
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

async function renderTicket(
  role: "customer" | "agent",
  options: {
    search?: Record<string, string | string[] | undefined>;
    messages?: unknown[];
    thread?: unknown[];
    events?: unknown[];
  } = {},
) {
  mocks.requireTicketPage.mockResolvedValue({
    claims: { sub: role === "customer" ? "maya-id" : "jordan-id" },
    organization: ORG,
    role,
  });
  mocks.getTicketDetail.mockResolvedValue(customerTicketDetail());
  mocks.getStaffTicketDetail.mockResolvedValue(staffTicketDetail());
  mocks.listAssignableStaff.mockResolvedValue([]);
  mocks.listPublicMessages.mockResolvedValue({
    messages: options.messages ?? [mayaSeed, jordanSeed],
    hasMore: false,
    nextCursor: null,
  });
  mocks.listThreadMessages.mockResolvedValue({
    messages: options.thread ?? [mayaSeed, jordanSeed],
    hasMore: false,
    nextCursor: null,
  });
  mocks.listTicketEvents.mockResolvedValue(options.events ?? []);
  const element = await TicketDetailPage({
    params: Promise.resolve({
      orgSlug: "harbour-supply",
      ticketNumber: "1046",
    }),
    searchParams: Promise.resolve(options.search ?? {}),
  });
  return renderToStaticMarkup(element);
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
  mocks.getDemoRequestContext.mockResolvedValue({
    status: "active",
    assignment: ASSIGNMENT,
  });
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
  it("shows step 1 on Maya's ticket after her reply and never queries internal notes", async () => {
    const html = await renderTicket("customer", {
      messages: [mayaSeed, jordanSeed, mayaReply],
    });

    expect(html).toMatch(/<h1>Refund missing from February invoice<\/h1>/);
    expect(html).toContain("Step 1 of 4 · Done");
    expect(html).toContain("Maya&#x27;s reply is in");
    expect(html).toContain("Continue as Jordan");
    expect(html.indexOf("<h1>")).toBeLessThan(
      html.indexOf("Maya&#x27;s reply is in"),
    );
    expect(html).toContain("order-1");
    expect(html).toContain("order-2");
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
    expect(html).toContain("Maya never receives Jordan&#x27;s internal note.");
    expect(html).toContain("Continue as Priya");
    expect(html).not.toContain("Step 1 of 4 · Done");
    expect(html).not.toContain("FINANCE-INTERNAL-7Q2Z");
    expect(html).not.toContain('data-visibility="internal"');
    expect(html).not.toContain("h-[calc(100svh-3.5rem)]");
    expect(html).toContain("order-1");
    expect(html).toContain("order-3");
    expect(mocks.listThreadMessages).not.toHaveBeenCalled();
  });

  it("hides the guide on ?tour=free", async () => {
    const html = await renderTicket("customer", {
      search: { tour: "free" },
      messages: [mayaSeed, jordanSeed, mayaReply],
    });
    expect(html).not.toContain("Maya&#x27;s reply is in");
    expect(html).toContain("data-request-composer");
  });

  it("shows step 2 on Jordan's ticket after assignment, public reply and internal note", async () => {
    const html = await renderTicket("agent", {
      thread: [mayaSeed, jordanSeed, mayaReply, jordanReply, jordanNote],
      events: [assignmentEvent],
    });

    expect(html).toContain("Step 2 of 4 · Done");
    expect(html).toContain("Jordan&#x27;s reply and note are in");
    expect(html).toContain("Continue as Maya");
    expect(html).toContain("Assigned to yourself");
    expect(html).toContain("Replied publicly");
    expect(html).toContain("Added an internal note");
    expect(html).not.toContain("h-[calc(100svh-3.5rem)]");
    expect(html).toContain("order-1");
    expect(html).toContain("order-5");
    expect(html).toContain("[&amp;_[data-staff-thread]]:flex-none");
    expect(html).toContain("[&amp;_[data-staff-thread]]:overflow-visible");
  });

  it("shows step 4 owner evidence on the dashboard from real queries and hides it on ?tour=free", async () => {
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

    const html = renderToStaticMarkup(
      await DashboardPage({
        params: Promise.resolve({ orgSlug: "harbour-supply" }),
        searchParams: Promise.resolve({}),
      }),
    );

    expect(html).toContain("Step 4 of 4");
    expect(html).toContain("Priya sees the whole record");
    expect(html).toContain("Open ticket history");
    expect(html).toContain("Explore freely");
    expect(html).toContain('href="/o/harbour-supply/tickets/1046"');
    expect(html).toContain('href="/o/harbour-supply?tour=free"');
    expect(html).toContain("order-1");
    expect(html).toContain("order-2");

    const free = renderToStaticMarkup(
      await DashboardPage({
        params: Promise.resolve({ orgSlug: "harbour-supply" }),
        searchParams: Promise.resolve({ tour: "free" }),
      }),
    );
    expect(free).not.toContain("Priya sees the whole record");
  });
});
