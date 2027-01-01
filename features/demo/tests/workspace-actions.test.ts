import { beforeEach, describe, expect, it, vi } from "vitest";
import { ForbiddenError } from "@/lib/observability/errors";

const mocks = vi.hoisted(() => ({
  requireRealActionSession: vi.fn(),
  requireDemoActionSession: vi.fn(),
  realSessionError: null as unknown,
  demoSessionError: null as unknown,
  resolveOrganizationForClaims: vi.fn(),
  createTicket: vi.fn(),
  assignTicket: vi.fn(),
  updateTicket: vi.fn(),
  createReply: vi.fn(),
  listPublicMessages: vi.fn(),
  listThreadMessages: vi.fn(),
  getTicketCountsRevisionForClaims: vi.fn(),
  markNotificationReadForClaims: vi.fn(),
  markAllNotificationsReadForClaims: vi.fn(),
  getNotificationOrganizationIdForClaims: vi.fn(),
  updateMemberRole: vi.fn(),
  updateMemberStatus: vi.fn(),
  revalidatePath: vi.fn(),
  redirect: vi.fn(),
  logError: vi.fn(),
}));

const REAL_CLAIMS = {
  sub: "20000000-0000-4000-8000-000000000001",
  claims: { sub: "20000000-0000-4000-8000-000000000001" },
};
const DEMO_ORG_ID = "20000000-0000-4000-8000-000000000010";
const REAL_ORG_ID = "20000000-0000-4000-8000-000000000099";
const OTHER_ORG_ID = "20000000-0000-4000-8000-000000000098";
const DEMO_SLUG = "harbour-supply";
const TICKET_ID = "20000000-0000-4000-8000-000000000020";

const DEMO_SESSION = {
  mode: "demo" as const,
  claims: {
    sub: "20000000-0000-4000-8000-000000000002",
    claims: { sub: "20000000-0000-4000-8000-000000000002" },
  },
  assignmentId: "20000000-0000-4000-8000-000000000000",
  organizationId: DEMO_ORG_ID,
  organizationSlug: DEMO_SLUG,
  persona: "owner" as const,
};

vi.mock("next/cache", () => ({ revalidatePath: mocks.revalidatePath }));
vi.mock("next/navigation", () => ({ redirect: mocks.redirect }));
vi.mock("@/lib/observability/logger", () => ({
  logError: mocks.logError,
}));
vi.mock("@/lib/auth/action-session", () => ({
  requireRealActionSession: async () => {
    if (mocks.realSessionError) throw mocks.realSessionError;
    return { mode: "real" as const, claims: REAL_CLAIMS };
  },
  requireDemoActionSession: async () => {
    if (mocks.demoSessionError) throw mocks.demoSessionError;
    return DEMO_SESSION;
  },
  requireActionSession: async (mode: "real" | "demo") => {
    if (mode === "demo") {
      if (mocks.demoSessionError) throw mocks.demoSessionError;
      return DEMO_SESSION;
    }
    if (mocks.realSessionError) throw mocks.realSessionError;
    return { mode: "real" as const, claims: REAL_CLAIMS };
  },
  assertDemoOrganizationSlug: (
    session: { organizationSlug: string },
    slug: string,
  ) => {
    if (!slug || slug !== session.organizationSlug) throw new ForbiddenError();
  },
  assertDemoOrganizationId: (
    session: { organizationId: string },
    id: string,
  ) => {
    if (!id || id !== session.organizationId) throw new ForbiddenError();
  },
}));
vi.mock("@/lib/tenant/resolve-organization", () => ({
  resolveOrganizationForClaims: mocks.resolveOrganizationForClaims,
}));
vi.mock("@/features/tickets/mutations", () => ({
  createTicket: mocks.createTicket,
  assignTicket: mocks.assignTicket,
  updateTicket: mocks.updateTicket,
}));
vi.mock("@/features/conversations/mutations", () => ({
  createReply: mocks.createReply,
}));
vi.mock("@/features/conversations/queries", () => ({
  listPublicMessages: mocks.listPublicMessages,
  listThreadMessages: mocks.listThreadMessages,
}));
vi.mock("@/features/dashboard/queries", () => ({
  getTicketCountsRevisionForClaims: mocks.getTicketCountsRevisionForClaims,
}));
vi.mock("@/features/notifications/mutations", () => ({
  markNotificationReadForClaims: mocks.markNotificationReadForClaims,
  markAllNotificationsReadForClaims: mocks.markAllNotificationsReadForClaims,
  getNotificationOrganizationIdForClaims:
    mocks.getNotificationOrganizationIdForClaims,
}));
vi.mock("@/features/members/mutations", () => ({
  updateMemberRole: mocks.updateMemberRole,
  updateMemberStatus: mocks.updateMemberStatus,
}));

import {
  assignTicketAction,
  createTicketAction,
  demoAssignTicketAction,
  demoCreateTicketAction,
  demoUpdateTicketAction,
  updateTicketAction,
} from "@/features/tickets/actions";
import { demoReplyAction, replyAction } from "@/features/conversations/actions";
import { demoLoadEarlierRepliesAction } from "@/features/conversations/thread-actions";
import { demoCheckTicketCountsRevisionAction } from "@/features/dashboard/actions";
import {
  demoMarkAllNotificationsReadAction,
  demoMarkNotificationReadAction,
} from "@/features/notifications/actions";
import {
  demoChangeMemberRoleAction,
  demoChangeMemberStatusAction,
} from "@/features/members/actions";

const idle = { status: "idle" } as const;

function resolved(slug: string, id: string, role = "agent") {
  return {
    organization: { id, name: slug, slug },
    membership: { role, status: "active" as const },
    requestedSlug: slug,
  };
}

function form(values: Record<string, string>): FormData {
  const data = new FormData();
  for (const [key, value] of Object.entries(values)) data.set(key, value);
  return data;
}

beforeEach(() => {
  vi.clearAllMocks();
  mocks.realSessionError = null;
  mocks.demoSessionError = null;
  mocks.resolveOrganizationForClaims.mockImplementation(
    async (_claims: unknown, slug: string) => {
      if (slug === DEMO_SLUG) return resolved(DEMO_SLUG, DEMO_ORG_ID, "owner");
      if (slug === "real-org") return resolved("real-org", REAL_ORG_ID);
      if (slug === "other-demo") {
        return resolved("other-demo", OTHER_ORG_ID, "owner");
      }
      return null;
    },
  );
  mocks.createTicket.mockResolvedValue({
    id: TICKET_ID,
    number: 77,
    subject: "Demo ticket",
    status: "open",
    createdAt: new Date("2026-12-30T10:00:00.000Z"),
  });
  mocks.assignTicket.mockResolvedValue({
    assignee: null,
    version: 2,
    changed: true,
  });
  mocks.updateTicket.mockResolvedValue({
    status: "in_progress",
    priority: "normal",
    version: 2,
    changed: true,
  });
  mocks.createReply.mockResolvedValue({
    message: {
      id: TICKET_ID,
      body: "Reply body",
      createdAt: "2026-12-30T10:00:00.000Z",
      visibility: "public",
      author: { displayName: "Demo", isDeleted: false },
    },
    reopened: false,
  });
  mocks.listPublicMessages.mockResolvedValue({
    messages: [],
    hasMore: false,
    nextCursor: null,
  });
  mocks.listThreadMessages.mockResolvedValue({
    messages: [],
    hasMore: false,
    nextCursor: null,
  });
  mocks.getTicketCountsRevisionForClaims.mockResolvedValue({
    revision: "rev-1",
    updatedAt: "2026-12-30T10:00:00.000Z",
  });
  mocks.markNotificationReadForClaims.mockResolvedValue(true);
  mocks.markAllNotificationsReadForClaims.mockResolvedValue(1);
  mocks.getNotificationOrganizationIdForClaims.mockResolvedValue(DEMO_ORG_ID);
  mocks.updateMemberRole.mockResolvedValue({
    membershipId: "20000000-0000-4000-8000-000000000030",
    userId: "20000000-0000-4000-8000-000000000031",
    displayName: "Demo Agent",
    role: "admin",
    status: "active",
  });
  mocks.updateMemberStatus.mockResolvedValue({
    membershipId: "20000000-0000-4000-8000-000000000030",
    userId: "20000000-0000-4000-8000-000000000031",
    displayName: "Demo Agent",
    role: "agent",
    status: "removed",
  });
  mocks.redirect.mockImplementation(() => {
    throw new Error("NEXT_REDIRECT");
  });
});

describe("demo action tamper resistance", () => {
  it("rejects a demo create-ticket action with a real organisation slug", async () => {
    const state = await demoCreateTicketAction(
      idle,
      form({
        orgSlug: "real-org",
        subject: "Tamper",
        description: "Trying a real org slug",
        idempotencyKey: "30000000-0000-4000-8000-000000000001",
      }),
    );
    expect(state).toMatchObject({ status: "error", code: "forbidden" });
    expect(mocks.createTicket).not.toHaveBeenCalled();
  });

  it("rejects attachments and another assignment target in demo create", async () => {
    const withAttachment = form({
      orgSlug: DEMO_SLUG,
      subject: "Tamper",
      description: "Trying an attachment",
      idempotencyKey: "30000000-0000-4000-8000-000000000001",
    });
    withAttachment.append(
      "attachmentIds",
      "30000000-0000-4000-8000-000000000099",
    );
    expect(await demoCreateTicketAction(idle, withAttachment)).toMatchObject({
      status: "error",
      code: "forbidden",
    });
    expect(
      await demoCreateTicketAction(
        idle,
        form({
          orgSlug: "other-demo",
          subject: "Tamper",
          description: "Another assignment",
          idempotencyKey: "30000000-0000-4000-8000-000000000001",
        }),
      ),
    ).toMatchObject({ status: "error", code: "forbidden" });
    expect(mocks.createTicket).not.toHaveBeenCalled();
  });

  it("rejects demo assign/update with a real or foreign organisation slug", async () => {
    for (const orgSlug of ["real-org", "other-demo"]) {
      expect(
        await demoAssignTicketAction(
          idle,
          form({
            orgSlug,
            ticketId: TICKET_ID,
            assigneeUserId: "unassigned",
            version: "1",
          }),
        ),
      ).toMatchObject({ status: "error", code: "failed" });
      expect(
        await demoUpdateTicketAction(
          idle,
          form({
            orgSlug,
            ticketId: TICKET_ID,
            field: "status",
            status: "closed",
            version: "1",
          }),
        ),
      ).toMatchObject({ status: "error", code: "failed" });
    }
    expect(mocks.assignTicket).not.toHaveBeenCalled();
    expect(mocks.updateTicket).not.toHaveBeenCalled();
  });

  it("rejects demo reply/thread probes outside the active assignment and demo attachments", async () => {
    expect(
      await demoReplyAction(
        idle,
        form({
          orgSlug: "real-org",
          ticketId: TICKET_ID,
          body: "Tamper reply",
          visibility: "public",
          idempotencyKey: "30000000-0000-4000-8000-000000000001",
          version: "1",
        }),
      ),
    ).toMatchObject({ status: "error", code: "forbidden" });

    const withAttachment = form({
      orgSlug: DEMO_SLUG,
      ticketId: TICKET_ID,
      body: "Tamper reply",
      visibility: "public",
      idempotencyKey: "30000000-0000-4000-8000-000000000001",
      version: "1",
    });
    withAttachment.append(
      "attachmentIds",
      "30000000-0000-4000-8000-000000000099",
    );
    expect(await demoReplyAction(idle, withAttachment)).toMatchObject({
      status: "error",
      code: "forbidden",
    });
    expect(mocks.createReply).not.toHaveBeenCalled();

    const cursor = Buffer.from(
      JSON.stringify({
        v: 1,
        createdAt: "2026-12-30T10:00:00.000000Z",
        id: TICKET_ID,
      }),
    ).toString("base64url");
    expect(
      await demoLoadEarlierRepliesAction({
        orgSlug: "real-org",
        ticketId: TICKET_ID,
        cursor,
      }),
    ).toMatchObject({ status: "error", code: "forbidden" });
    expect(mocks.listPublicMessages).not.toHaveBeenCalled();
    expect(mocks.listThreadMessages).not.toHaveBeenCalled();
  });

  it("returns no revision and refuses cross-assignment notification mutations", async () => {
    expect(await demoCheckTicketCountsRevisionAction("real-org")).toBeNull();
    expect(mocks.getTicketCountsRevisionForClaims).not.toHaveBeenCalled();

    expect(
      await demoMarkAllNotificationsReadAction(
        "20000000-0000-4000-8000-000000000099",
      ),
    ).toEqual({ status: "forbidden" });
    expect(mocks.markAllNotificationsReadForClaims).not.toHaveBeenCalled();

    mocks.getNotificationOrganizationIdForClaims.mockResolvedValueOnce(
      REAL_ORG_ID,
    );
    expect(
      await demoMarkNotificationReadAction(
        "20000000-0000-4000-8000-000000000099",
      ),
    ).toEqual({ status: "forbidden" });
    expect(mocks.markNotificationReadForClaims).not.toHaveBeenCalled();
    expect(
      await demoMarkNotificationReadAction(
        "20000000-0000-4000-8000-000000000031",
      ),
    ).toEqual({ status: "ok", changed: true });
    expect(mocks.markNotificationReadForClaims).toHaveBeenCalledWith(
      DEMO_SESSION.claims,
      "20000000-0000-4000-8000-000000000031",
    );
  });

  it("never lets a client-supplied mode choose authentication", async () => {
    await expect(
      updateTicketAction(
        idle,
        form({
          mode: "demo",
          orgSlug: "real-org",
          ticketId: TICKET_ID,
          field: "status",
          status: "in_progress",
          version: "1",
        }),
      ),
    ).resolves.toMatchObject({ status: "updated" });
    expect(mocks.updateTicket).toHaveBeenCalledWith(
      REAL_CLAIMS,
      REAL_ORG_ID,
      TICKET_ID,
      expect.objectContaining({ field: "status" }),
    );

    vi.clearAllMocks();
    mocks.resolveOrganizationForClaims.mockImplementation(
      async (_claims: unknown, slug: string) =>
        slug === "real-org" ? resolved("real-org", REAL_ORG_ID, "agent") : null,
    );
    mocks.assignTicket.mockResolvedValue({
      assignee: null,
      version: 2,
      changed: true,
    });
    const demoState = await demoAssignTicketAction(
      idle,
      form({
        mode: "real",
        orgSlug: "real-org",
        ticketId: TICKET_ID,
        assigneeUserId: "unassigned",
        version: "1",
      }),
    );
    expect(demoState).toMatchObject({ status: "error", code: "failed" });
    expect(mocks.assignTicket).not.toHaveBeenCalled();
  });

  it("denies demo identities at real action boundaries with safe errors", async () => {
    mocks.realSessionError = new ForbiddenError();
    expect(
      await createTicketAction(
        idle,
        form({
          orgSlug: "real-org",
          subject: "Tamper",
          description: "Demo identity on real action",
          idempotencyKey: "30000000-0000-4000-8000-000000000001",
        }),
      ),
    ).toMatchObject({ status: "error", code: "forbidden" });
    expect(
      await replyAction(
        idle,
        form({
          orgSlug: "real-org",
          ticketId: TICKET_ID,
          body: "Tamper",
          visibility: "public",
          idempotencyKey: "30000000-0000-4000-8000-000000000001",
          version: "1",
        }),
      ),
    ).toMatchObject({ status: "error", code: "forbidden" });
    expect(mocks.createTicket).not.toHaveBeenCalled();
    expect(mocks.createReply).not.toHaveBeenCalled();
  });

  it("scopes demo member actions to the assignment organisation and rejects real org ids", async () => {
    const membershipId = "20000000-0000-4000-8000-000000000030";
    expect(
      await demoChangeMemberStatusAction(
        idle,
        form({
          organizationId: "20000000-0000-4000-8000-000000000099",
          membershipId,
          action: "remove",
          expectedStatus: "active",
        }),
      ),
    ).toMatchObject({ status: "error", code: "forbidden" });
    expect(mocks.updateMemberStatus).not.toHaveBeenCalled();

    expect(
      await demoChangeMemberRoleAction(
        idle,
        form({
          organizationId: "20000000-0000-4000-8000-000000000099",
          membershipId,
          role: "admin",
          expectedRole: "agent",
        }),
      ),
    ).toMatchObject({ status: "error", code: "forbidden" });
    expect(mocks.updateMemberRole).not.toHaveBeenCalled();

    expect(
      await demoChangeMemberStatusAction(
        idle,
        form({
          organizationId: DEMO_ORG_ID,
          membershipId,
          action: "remove",
          expectedStatus: "active",
        }),
      ),
    ).toMatchObject({ status: "success", message: "removed" });
    expect(mocks.updateMemberStatus).toHaveBeenCalledWith(
      DEMO_SESSION.claims,
      expect.objectContaining({ organizationId: DEMO_ORG_ID }),
    );
    expect(mocks.revalidatePath).toHaveBeenCalledWith(
      "/demo/o/[orgSlug]/members",
      "page",
    );
  });
});
