import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  ConflictError,
  ForbiddenError,
  IneligibleAssigneeError,
  NotFoundError,
  UnauthenticatedError,
  ValidationError,
} from "@/lib/observability/errors";

const mocks = vi.hoisted(() => ({
  requireUser: vi.fn(),
  resolveOrganizationForClaims: vi.fn(),
  createTicket: vi.fn(),
  assignTicket: vi.fn(),
  updateTicket: vi.fn(),
  revalidatePath: vi.fn(),
}));

vi.mock("next/cache", () => ({ revalidatePath: mocks.revalidatePath }));
vi.mock("@/lib/auth/server", () => ({
  requireUser: mocks.requireUser,
  requireRealUser: mocks.requireUser,
}));
vi.mock("@/lib/auth/action-session", () => ({
  requireRealActionSession: async () => {
    const user = await mocks.requireUser();
    return { mode: "real", claims: { sub: user.id, claims: { sub: user.id } } };
  },
  requireDemoActionSession: async () => {
    const user = await mocks.requireUser();
    return {
      mode: "demo",
      claims: { sub: user.id, claims: { sub: user.id } },
      assignmentId: "00000000-0000-4000-8000-000000000001",
      organizationId: "00000000-0000-4000-8000-000000000002",
      organizationSlug: "demo-org",
      persona: "owner",
    };
  },
  requireActionSession: async (mode: "real" | "demo") => {
    const user = await mocks.requireUser();
    return mode === "demo"
      ? {
          mode: "demo",
          claims: { sub: user.id, claims: { sub: user.id } },
          assignmentId: "00000000-0000-4000-8000-000000000001",
          organizationId: "00000000-0000-4000-8000-000000000002",
          organizationSlug: "demo-org",
          persona: "owner",
        }
      : {
          mode: "real",
          claims: { sub: user.id, claims: { sub: user.id } },
        };
  },
  assertDemoOrganizationSlug: () => {},
  assertDemoOrganizationId: () => {},
}));
vi.mock("@/lib/tenant/resolve-organization", () => ({
  resolveOrganizationForClaims: mocks.resolveOrganizationForClaims,
}));
vi.mock("@/features/tickets/mutations", () => ({
  createTicket: mocks.createTicket,
  assignTicket: mocks.assignTicket,
  updateTicket: mocks.updateTicket,
}));

import { assignTicketAction } from "@/features/tickets/actions";

const user = {
  id: "c1000000-0000-4000-8000-000000000001",
  email: "agent@example.test",
  user_metadata: { full_name: "Agent" },
};

const ORGANIZATION_ID = "c1100000-0000-4000-8000-000000000001";
const OTHER_ORGANIZATION_ID = "c1100000-0000-4000-8000-000000000099";
const TICKET_ID = "c1200000-0000-4000-8000-000000000001";
const AGENT_ID = "c2000000-0000-4000-8000-000000000001";
const SESSION_EXPIRED_TITLE =
  "Your session has expired. Sign in again and try again.";
const FAILED_NOTICE = {
  title: "The assignee could not be changed",
  body: "Nothing was changed. Try again.",
};

const resolvedOrganization = {
  organization: { id: ORGANIZATION_ID, name: "Northwind", slug: "northwind" },
  membership: { role: "admin" as const, status: "active" as const },
  requestedSlug: "northwind",
};

const idle = { status: "idle" } as const;

function form(overrides: Record<string, string> = {}): FormData {
  const formData = new FormData();
  const values = {
    orgSlug: "northwind",
    organizationId: OTHER_ORGANIZATION_ID,
    ticketId: TICKET_ID,
    assigneeUserId: AGENT_ID,
    version: "2",
    ...overrides,
  };
  for (const [key, value] of Object.entries(values)) {
    formData.set(key, value);
  }
  return formData;
}

beforeEach(() => {
  vi.clearAllMocks();
  mocks.requireUser.mockResolvedValue(user);
  mocks.resolveOrganizationForClaims.mockResolvedValue(resolvedOrganization);
  mocks.assignTicket.mockResolvedValue({
    assignee: { userId: AGENT_ID, displayName: "Aaron Agent" },
    version: 2,
    changed: true,
  });
});

describe("assignTicketAction success", () => {
  it("assigns with the resolved organisation and revalidates both paths in order", async () => {
    const state = await assignTicketAction(idle, form());

    expect(state).toEqual({
      status: "updated",
      assignee: { userId: AGENT_ID, displayName: "Aaron Agent" },
      version: 2,
      changed: true,
    });
    expect(mocks.requireUser).toHaveBeenCalledTimes(1);
    expect(mocks.resolveOrganizationForClaims).toHaveBeenCalledWith(
      { sub: user.id, claims: { sub: user.id } },
      "northwind",
    );
    expect(mocks.assignTicket).toHaveBeenCalledWith(
      { sub: user.id, claims: { sub: user.id } },
      ORGANIZATION_ID,
      TICKET_ID,
      { assigneeUserId: AGENT_ID, version: 2 },
    );
    // The client-sent organisation id is ignored; only the resolved id is used.
    expect(mocks.assignTicket).not.toHaveBeenCalledWith(
      expect.anything(),
      OTHER_ORGANIZATION_ID,
      expect.anything(),
      expect.anything(),
    );
    expect(mocks.revalidatePath.mock.calls).toEqual([
      ["/o/[orgSlug]/tickets/[ticketNumber]", "page"],
      ["/o/[orgSlug]/tickets", "page"],
    ]);
  });

  it("accepts the unassigned sentinel and parses the version to a number", async () => {
    mocks.assignTicket.mockResolvedValue({
      assignee: null,
      version: 2,
      changed: true,
    });

    const state = await assignTicketAction(
      idle,
      form({ assigneeUserId: "unassigned", version: "2" }),
    );

    expect(state).toEqual({
      status: "updated",
      assignee: null,
      version: 2,
      changed: true,
    });
    expect(mocks.assignTicket).toHaveBeenCalledWith(
      expect.anything(),
      ORGANIZATION_ID,
      TICKET_ID,
      { assigneeUserId: "unassigned", version: 2 },
    );
  });

  it("returns a no-op without revalidating", async () => {
    mocks.assignTicket.mockResolvedValue({
      assignee: { userId: AGENT_ID, displayName: "Aaron Agent" },
      version: 1,
      changed: false,
    });

    const state = await assignTicketAction(idle, form({ version: "1" }));

    expect(state).toEqual({
      status: "updated",
      assignee: { userId: AGENT_ID, displayName: "Aaron Agent" },
      version: 1,
      changed: false,
    });
    expect(mocks.revalidatePath).not.toHaveBeenCalled();
  });
});

describe("assignTicketAction validation", () => {
  it.each([
    ["malformed ticket id", { ticketId: "not-a-uuid" }],
    ["empty ticket id", { ticketId: "" }],
    ["malformed assignee", { assigneeUserId: "not-a-uuid" }],
    ["empty assignee", { assigneeUserId: "" }],
    ["zero version", { version: "0" }],
    ["fractional version", { version: "1.5" }],
    ["non-numeric version", { version: "not-a-number" }],
    ["empty version", { version: "" }],
  ])("rejects a %s before requiring a session", async (_label, overrides) => {
    const state = await assignTicketAction(idle, form(overrides));

    expect(state).toEqual({
      status: "error",
      code: "failed",
      notice: FAILED_NOTICE,
    });
    expect(mocks.requireUser).not.toHaveBeenCalled();
    expect(mocks.assignTicket).not.toHaveBeenCalled();
    expect(mocks.revalidatePath).not.toHaveBeenCalled();
  });
});

describe("assignTicketAction error mappings", () => {
  it("maps an ineligible target to its own notice", async () => {
    mocks.assignTicket.mockRejectedValue(new IneligibleAssigneeError());

    const state = await assignTicketAction(idle, form());

    expect(state).toEqual({
      status: "error",
      code: "ineligible",
      notice: {
        title: "That member is no longer eligible",
        body: "Nothing was changed. Choose another assignee.",
      },
    });
    expect(mocks.revalidatePath).not.toHaveBeenCalled();
  });

  it("maps a conflict to the review-latest notice", async () => {
    mocks.assignTicket.mockRejectedValue(
      new ConflictError({ code: "assign_version_conflict" }),
    );

    const state = await assignTicketAction(idle, form());

    expect(state).toEqual({
      status: "error",
      code: "conflict",
      notice: {
        title: "This ticket changed while you were working",
        body: "Review the latest before changing the assignee.",
        action: "review-latest",
      },
    });
    expect(mocks.revalidatePath).not.toHaveBeenCalled();
  });

  it("maps an expired session to the sign-in notice", async () => {
    mocks.requireUser.mockRejectedValue(new UnauthenticatedError());

    const state = await assignTicketAction(idle, form());

    expect(state).toEqual({
      status: "error",
      code: "unauthenticated",
      notice: {
        title: SESSION_EXPIRED_TITLE,
        body: "",
        action: "sign-in",
      },
    });
    expect(mocks.assignTicket).not.toHaveBeenCalled();
    expect(mocks.revalidatePath).not.toHaveBeenCalled();
  });

  it("maps a mutation-time unauthenticated error to the sign-in notice", async () => {
    mocks.assignTicket.mockRejectedValue(new UnauthenticatedError());

    const state = await assignTicketAction(idle, form());

    expect(state).toMatchObject({
      status: "error",
      code: "unauthenticated",
      notice: { action: "sign-in" },
    });
    expect(mocks.revalidatePath).not.toHaveBeenCalled();
  });

  it.each([
    ["validation", new ValidationError()],
    ["forbidden", new ForbiddenError()],
    ["not found", new NotFoundError()],
    ["unexpected", new Error("boom")],
  ])("maps %s to the generic failure notice", async (_label, error) => {
    mocks.assignTicket.mockRejectedValue(error);

    const state = await assignTicketAction(idle, form());

    expect(state).toEqual({
      status: "error",
      code: "failed",
      notice: FAILED_NOTICE,
    });
    expect(mocks.revalidatePath).not.toHaveBeenCalled();
  });

  it("maps an unresolved organisation to failed before calling the mutation", async () => {
    mocks.resolveOrganizationForClaims.mockResolvedValue(null);

    const state = await assignTicketAction(idle, form());

    expect(state).toEqual({
      status: "error",
      code: "failed",
      notice: FAILED_NOTICE,
    });
    expect(mocks.assignTicket).not.toHaveBeenCalled();
    expect(mocks.revalidatePath).not.toHaveBeenCalled();
  });

  it("maps an inactive organisation membership to failed before calling the mutation", async () => {
    mocks.resolveOrganizationForClaims.mockResolvedValue({
      ...resolvedOrganization,
      membership: { role: "admin", status: "suspended" },
    });

    const state = await assignTicketAction(idle, form());

    expect(state).toEqual({
      status: "error",
      code: "failed",
      notice: FAILED_NOTICE,
    });
    expect(mocks.assignTicket).not.toHaveBeenCalled();
    expect(mocks.revalidatePath).not.toHaveBeenCalled();
  });
});
