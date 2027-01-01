import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  ForbiddenError,
  InvalidTicketChangeError,
  NotFoundError,
  UnauthenticatedError,
  ValidationError,
  VersionConflictError,
} from "@/lib/observability/errors";

const mocks = vi.hoisted(() => ({
  requireUser: vi.fn(),
  resolveOrganizationForClaims: vi.fn(),
  createTicket: vi.fn(),
  assignTicket: vi.fn(),
  updateTicket: vi.fn(),
  revalidatePath: vi.fn(),
  redirect: vi.fn(),
}));

vi.mock("next/cache", () => ({ revalidatePath: mocks.revalidatePath }));
vi.mock("next/navigation", () => ({ redirect: mocks.redirect }));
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

import { updateTicketAction } from "@/features/tickets/actions";

const user = {
  id: "aa000000-0000-4000-8000-000000000001",
  email: "agent@example.test",
  user_metadata: { full_name: "Agent" },
};

const ORGANIZATION_ID = "aa100000-0000-4000-8000-000000000001";
const OTHER_ORGANIZATION_ID = "aa100000-0000-4000-8000-000000000099";
const TICKET_ID = "aa200000-0000-4000-8000-000000000001";
const SESSION_EXPIRED_TITLE =
  "Your session has expired. Sign in again and try again.";
const CONFLICT_NOTICE = {
  title: "This ticket changed while you were working",
  body: "A teammate updated the ticket after you opened it. Review the latest before making changes.",
  action: "review-latest",
};
const GENERIC_MALFORMED_NOTICE = {
  title: "The ticket could not be updated",
  body: "Nothing was changed. Try again.",
};
const STATUS_FAILED_NOTICE = {
  title: "The status could not be changed",
  body: "Nothing was changed. Try again.",
};
const PRIORITY_FAILED_NOTICE = {
  title: "The priority could not be changed",
  body: "Nothing was changed. Try again.",
};

const resolvedOrganization = {
  organization: { id: ORGANIZATION_ID, name: "Northwind", slug: "northwind" },
  membership: { role: "agent" as const, status: "active" as const },
  requestedSlug: "northwind",
};

const idle = { status: "idle" } as const;

function form(overrides: Record<string, string> = {}): FormData {
  const formData = new FormData();
  const values = {
    orgSlug: "northwind",
    organizationId: OTHER_ORGANIZATION_ID,
    ticketId: TICKET_ID,
    field: "status",
    status: "in_progress",
    priority: "high",
    version: "2",
    ...overrides,
  };
  for (const [key, value] of Object.entries(values)) {
    formData.set(key, value);
  }
  return formData;
}

function formFor(field: "status" | "priority"): FormData {
  return form({ field });
}

beforeEach(() => {
  vi.clearAllMocks();
  mocks.requireUser.mockResolvedValue(user);
  mocks.resolveOrganizationForClaims.mockResolvedValue(resolvedOrganization);
  mocks.updateTicket.mockResolvedValue({
    status: "in_progress",
    priority: "high",
    version: 2,
    changed: true,
  });
});

describe("updateTicketAction success", () => {
  it("updates status with the resolved organisation, both revalidations and the corrected success shape", async () => {
    const state = await updateTicketAction(idle, form());

    expect(state).toEqual({
      status: "updated",
      field: "status",
      ticketStatus: "in_progress",
      priority: "high",
      version: 2,
      changed: true,
    });
    expect(mocks.requireUser).toHaveBeenCalledTimes(1);
    expect(mocks.resolveOrganizationForClaims).toHaveBeenCalledWith(
      { sub: user.id, claims: { sub: user.id } },
      "northwind",
    );
    expect(mocks.updateTicket).toHaveBeenCalledWith(
      { sub: user.id, claims: { sub: user.id } },
      ORGANIZATION_ID,
      TICKET_ID,
      { field: "status", status: "in_progress", version: 2 },
    );
    expect(mocks.updateTicket).not.toHaveBeenCalledWith(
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

  it("updates priority with the parsed field and coerced version", async () => {
    mocks.updateTicket.mockResolvedValue({
      status: "open",
      priority: "urgent",
      version: 3,
      changed: true,
    });

    const state = await updateTicketAction(
      idle,
      form({ field: "priority", priority: "urgent", version: "3" }),
    );

    expect(state).toEqual({
      status: "updated",
      field: "priority",
      ticketStatus: "open",
      priority: "urgent",
      version: 3,
      changed: true,
    });
    expect(mocks.updateTicket).toHaveBeenCalledWith(
      { sub: user.id, claims: { sub: user.id } },
      ORGANIZATION_ID,
      TICKET_ID,
      { field: "priority", priority: "urgent", version: 3 },
    );
    expect(mocks.revalidatePath.mock.calls).toEqual([
      ["/o/[orgSlug]/tickets/[ticketNumber]", "page"],
      ["/o/[orgSlug]/tickets", "page"],
    ]);
  });

  it("returns a no-op without revalidating", async () => {
    mocks.updateTicket.mockResolvedValue({
      status: "open",
      priority: "normal",
      version: 1,
      changed: false,
    });

    const state = await updateTicketAction(
      idle,
      form({ field: "priority", priority: "normal", version: "1" }),
    );

    expect(state).toEqual({
      status: "updated",
      field: "priority",
      ticketStatus: "open",
      priority: "normal",
      version: 1,
      changed: false,
    });
    expect(mocks.revalidatePath).not.toHaveBeenCalled();
  });
});

describe("updateTicketAction validation", () => {
  it.each([
    ["missing field", { field: "" }],
    ["unknown field", { field: "assignee" }],
    ["malformed ticket id", { ticketId: "not-a-uuid" }],
    ["empty ticket id", { ticketId: "" }],
    ["invalid status", { field: "status", status: "bogus" }],
    ["empty status", { field: "status", status: "" }],
    ["invalid priority", { field: "priority", priority: "bogus" }],
    ["empty priority", { field: "priority", priority: "" }],
    ["zero version", { version: "0" }],
    ["fractional version", { version: "1.5" }],
    ["non-numeric version", { version: "not-a-number" }],
    ["empty version", { version: "" }],
    [
      "malformed priority field with readable field",
      { field: "priority", version: "0" },
    ],
  ])(
    "rejects %s with the malformed generic notice before session/mutation",
    async (_label, overrides) => {
      const state = await updateTicketAction(idle, form(overrides));

      expect(state).toEqual({
        status: "error",
        code: "failed",
        notice: GENERIC_MALFORMED_NOTICE,
      });
      expect(mocks.requireUser).not.toHaveBeenCalled();
      expect(mocks.updateTicket).not.toHaveBeenCalled();
      expect(mocks.revalidatePath).not.toHaveBeenCalled();
    },
  );

  it("rejects malformed input before session even when the session is also expired", async () => {
    mocks.requireUser.mockRejectedValue(new UnauthenticatedError());
    const state = await updateTicketAction(
      idle,
      form({ field: "priority", ticketId: "not-a-uuid", version: "bad" }),
    );

    expect(state).toEqual({
      status: "error",
      code: "failed",
      notice: GENERIC_MALFORMED_NOTICE,
    });
    expect(mocks.requireUser).not.toHaveBeenCalled();
    expect(mocks.updateTicket).not.toHaveBeenCalled();
  });
});

describe("updateTicketAction error mappings", () => {
  it("maps a version conflict to the review-latest conflict notice without revalidating", async () => {
    mocks.updateTicket.mockRejectedValue(new VersionConflictError());

    const state = await updateTicketAction(
      idle,
      form({ field: "priority", priority: "high", version: "4" }),
    );

    expect(state).toEqual({
      status: "error",
      code: "conflict",
      notice: CONFLICT_NOTICE,
    });
    expect(mocks.revalidatePath).not.toHaveBeenCalled();
  });

  it("maps an expired session before the mutation to the sign-in notice", async () => {
    mocks.requireUser.mockRejectedValue(new UnauthenticatedError());

    const state = await updateTicketAction(idle, form());

    expect(state).toEqual({
      status: "error",
      code: "unauthenticated",
      notice: {
        title: SESSION_EXPIRED_TITLE,
        body: "",
        action: "sign-in",
      },
    });
    expect(mocks.updateTicket).not.toHaveBeenCalled();
    expect(mocks.revalidatePath).not.toHaveBeenCalled();
  });

  it("maps an unauthenticated mutation error to the sign-in notice", async () => {
    mocks.updateTicket.mockRejectedValue(new UnauthenticatedError());

    const state = await updateTicketAction(idle, form({ field: "priority" }));

    expect(state).toEqual({
      status: "error",
      code: "unauthenticated",
      notice: {
        title: SESSION_EXPIRED_TITLE,
        body: "",
        action: "sign-in",
      },
    });
    expect(mocks.revalidatePath).not.toHaveBeenCalled();
  });

  it.each([
    ["status", STATUS_FAILED_NOTICE],
    ["priority", PRIORITY_FAILED_NOTICE],
  ] as const)(
    "uses the parsed %s failure notice for every post-parse error",
    async (field, expectedNotice) => {
      const errors = [
        new InvalidTicketChangeError(),
        new ValidationError(),
        new ForbiddenError(),
        new NotFoundError(),
        new Error("boom"),
      ];
      for (const error of errors) {
        mocks.updateTicket.mockRejectedValueOnce(error);
        const state = await updateTicketAction(idle, formFor(field));
        expect(state).toEqual({
          status: "error",
          code: "failed",
          notice: expectedNotice,
        });
      }
      expect(mocks.revalidatePath).not.toHaveBeenCalled();
    },
  );

  it.each([
    ["status", STATUS_FAILED_NOTICE],
    ["priority", PRIORITY_FAILED_NOTICE],
  ] as const)(
    "maps null or inactive organisation resolution to the parsed %s failure notice",
    async (field, expectedNotice) => {
      for (const resolution of [
        null,
        {
          ...resolvedOrganization,
          membership: { role: "agent", status: "suspended" },
        },
      ]) {
        mocks.resolveOrganizationForClaims.mockResolvedValueOnce(resolution);
        const state = await updateTicketAction(idle, formFor(field));
        expect(state).toEqual({
          status: "error",
          code: "failed",
          notice: expectedNotice,
        });
      }
      expect(mocks.updateTicket).not.toHaveBeenCalled();
      expect(mocks.revalidatePath).not.toHaveBeenCalled();
    },
  );
});
