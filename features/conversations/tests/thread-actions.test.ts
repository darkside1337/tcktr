import { beforeEach, describe, expect, it, vi } from "vitest";
import { UnauthenticatedError } from "@/lib/observability/errors";

const mocks = vi.hoisted(() => ({
  requireUser: vi.fn(),
  resolveOrganizationForClaims: vi.fn(),
  listPublicMessages: vi.fn(),
  listThreadMessages: vi.fn(),
  revalidatePath: vi.fn(),
  logError: vi.fn(),
}));

vi.mock("next/cache", () => ({ revalidatePath: mocks.revalidatePath }));
vi.mock("@/lib/observability/logger", () => ({
  logError: mocks.logError,
}));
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
vi.mock("@/features/conversations/queries", () => ({
  listPublicMessages: mocks.listPublicMessages,
  listThreadMessages: mocks.listThreadMessages,
}));

import { encodeMessageCursor } from "@/features/conversations/cursor";
import { loadEarlierRepliesAction } from "@/features/conversations/thread-actions";

const user = {
  id: "a1000000-0000-4000-8000-000000000001",
  email: "agent@example.test",
};
const ORGANIZATION_ID = "a1100000-0000-4000-8000-000000000001";
const TICKET_ID = "a1200000-0000-4000-8000-000000000001";
const CURSOR = {
  createdAt: "2026-12-17T10:00:00.123456Z",
  id: "a1300000-0000-4000-8000-000000000001",
};
const CURSOR_TOKEN = encodeMessageCursor(CURSOR);

function resolvedOrganization(role: "owner" | "customer" = "customer") {
  return {
    organization: { id: ORGANIZATION_ID, name: "Northwind", slug: "northwind" },
    membership: { role, status: "active" as const },
    requestedSlug: "northwind",
  };
}

const page = {
  messages: [
    {
      id: "a1400000-0000-4000-8000-000000000001",
      body: "Earlier reply",
      createdAt: "2026-12-16T10:00:00.000Z",
      author: { displayName: "Ada Agent", isDeleted: false },
      attachments: [],
    },
  ],
  hasMore: false,
  nextCursor: null,
};

beforeEach(() => {
  vi.clearAllMocks();
  mocks.requireUser.mockResolvedValue(user);
  mocks.resolveOrganizationForClaims.mockResolvedValue(resolvedOrganization());
  mocks.listPublicMessages.mockResolvedValue(page);
  mocks.listThreadMessages.mockResolvedValue(page);
});

describe("loadEarlierRepliesAction validation", () => {
  it("rejects invalid input and corrupt cursors before requiring a session", async () => {
    const invalid = [
      { orgSlug: "northwind", ticketId: TICKET_ID, cursor: "" },
      { orgSlug: "", ticketId: TICKET_ID, cursor: CURSOR_TOKEN },
      { orgSlug: "northwind", ticketId: "not-a-uuid", cursor: CURSOR_TOKEN },
      { orgSlug: "northwind", ticketId: TICKET_ID, cursor: "not base64url!" },
      {
        orgSlug: "northwind",
        ticketId: TICKET_ID,
        cursor: Buffer.from(
          JSON.stringify({ v: 1, ...CURSOR, id: "not-a-uuid" }),
          "utf8",
        ).toString("base64url"),
      },
      {
        orgSlug: "northwind",
        ticketId: TICKET_ID,
        cursor: Buffer.from(JSON.stringify({ ...CURSOR }), "utf8").toString(
          "base64url",
        ),
      },
    ];

    for (const input of invalid) {
      const result = await loadEarlierRepliesAction(input as never);
      expect(result.status).toBe("error");
      if (result.status === "error") {
        expect(result.code).toBe("validation");
      }
    }
    expect(mocks.requireUser).not.toHaveBeenCalled();
    expect(mocks.resolveOrganizationForClaims).not.toHaveBeenCalled();
    expect(mocks.listPublicMessages).not.toHaveBeenCalled();
    expect(mocks.listThreadMessages).not.toHaveBeenCalled();
  });
});

describe("loadEarlierRepliesAction", () => {
  it("loads public pages for a customer and ignores client-supplied role or limit", async () => {
    const result = await loadEarlierRepliesAction({
      orgSlug: "northwind",
      ticketId: TICKET_ID,
      cursor: CURSOR_TOKEN,
      role: "owner",
      limit: 500,
    } as never);

    expect(result).toEqual({
      status: "ok",
      messages: page.messages,
      hasMore: false,
      nextCursor: null,
    });
    expect(mocks.requireUser).toHaveBeenCalledTimes(1);
    expect(mocks.resolveOrganizationForClaims).toHaveBeenCalledWith(
      { sub: user.id, claims: { sub: user.id } },
      "northwind",
    );
    expect(mocks.listPublicMessages).toHaveBeenCalledWith(
      { sub: user.id, claims: { sub: user.id } },
      ORGANIZATION_ID,
      TICKET_ID,
      { before: CURSOR },
    );
    expect(mocks.listThreadMessages).not.toHaveBeenCalled();
    expect(mocks.revalidatePath).not.toHaveBeenCalled();
  });

  it("loads the staff stream for staff roles", async () => {
    mocks.resolveOrganizationForClaims.mockResolvedValue(
      resolvedOrganization("owner"),
    );

    const result = await loadEarlierRepliesAction({
      orgSlug: "northwind",
      ticketId: TICKET_ID,
      cursor: CURSOR_TOKEN,
    });

    expect(result.status).toBe("ok");
    expect(mocks.listThreadMessages).toHaveBeenCalledWith(
      { sub: user.id, claims: { sub: user.id } },
      ORGANIZATION_ID,
      TICKET_ID,
      { before: CURSOR },
    );
    expect(mocks.listPublicMessages).not.toHaveBeenCalled();
    expect(mocks.revalidatePath).not.toHaveBeenCalled();
  });

  it("maps missing or inactive membership to forbidden", async () => {
    mocks.resolveOrganizationForClaims.mockResolvedValue(null);

    const result = await loadEarlierRepliesAction({
      orgSlug: "northwind",
      ticketId: TICKET_ID,
      cursor: CURSOR_TOKEN,
    });

    expect(result).toMatchObject({ status: "error", code: "forbidden" });
    expect(mocks.listPublicMessages).not.toHaveBeenCalled();
    expect(mocks.listThreadMessages).not.toHaveBeenCalled();
  });

  it("maps an expired session to unauthenticated", async () => {
    mocks.requireUser.mockRejectedValue(new UnauthenticatedError());

    const result = await loadEarlierRepliesAction({
      orgSlug: "northwind",
      ticketId: TICKET_ID,
      cursor: CURSOR_TOKEN,
    });

    expect(result).toMatchObject({
      status: "error",
      code: "unauthenticated",
      notice: "Your session has expired. Sign in again and try again.",
    });
    expect(mocks.resolveOrganizationForClaims).not.toHaveBeenCalled();
  });

  it("maps query failures to a retryable unknown error and logs them", async () => {
    const failure = new Error("database down");
    mocks.listPublicMessages.mockRejectedValue(failure);

    const result = await loadEarlierRepliesAction({
      orgSlug: "northwind",
      ticketId: TICKET_ID,
      cursor: CURSOR_TOKEN,
    });

    expect(result).toEqual({
      status: "error",
      code: "unknown",
      notice: "Earlier replies could not be loaded. Try again.",
    });
    expect(mocks.logError).toHaveBeenCalledWith(
      "action.conversations.load_earlier.failed",
      failure,
      { action: "loadEarlierRepliesAction" },
    );
  });
});
