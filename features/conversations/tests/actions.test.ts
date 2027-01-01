import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  AttachmentRejectedError,
  ConflictError,
  ForbiddenError,
  NotFoundError,
  RateLimitError,
  UnauthenticatedError,
  ValidationError,
  VersionConflictError,
} from "@/lib/observability/errors";

const mocks = vi.hoisted(() => ({
  requireUser: vi.fn(),
  resolveOrganizationForClaims: vi.fn(),
  createReply: vi.fn(),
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
vi.mock("@/features/conversations/mutations", () => ({
  createReply: mocks.createReply,
}));

import { replyAction } from "@/features/conversations/actions";

const user = {
  id: "a1000000-0000-4000-8000-000000000001",
  email: "agent@example.test",
  user_metadata: { full_name: "Agent" },
};

const ORGANIZATION_ID = "a1100000-0000-4000-8000-000000000001";
const OTHER_ORGANIZATION_ID = "a1100000-0000-4000-8000-000000000099";
const TICKET_ID = "a1200000-0000-4000-8000-000000000001";
const MESSAGE_ID = "a1300000-0000-4000-8000-000000000001";
const IDEMPOTENCY_KEY = "a1400000-0000-4000-8000-000000000001";
const BODY = "Thanks, we are looking into it.";
const SESSION_EXPIRED_NOTICE =
  "Your session has expired. Sign in again and try again.";
const PUBLIC_FAILURE_NOTICE =
  "Your reply could not be sent. Nothing was sent. Try again.";
const INTERNAL_FAILURE_NOTICE =
  "Your note could not be saved. Nothing was saved. Try again.";

const idle = { status: "idle" } as const;

function resolvedOrganization(role: "owner" | "customer" = "customer") {
  return {
    organization: { id: ORGANIZATION_ID, name: "Northwind", slug: "northwind" },
    membership: { role, status: "active" as const },
    requestedSlug: "northwind",
  };
}

function form(overrides: Record<string, string> = {}): FormData {
  const formData = new FormData();
  const values = {
    orgSlug: "northwind",
    organizationId: OTHER_ORGANIZATION_ID,
    ticketId: TICKET_ID,
    body: BODY,
    visibility: "public",
    idempotencyKey: IDEMPOTENCY_KEY,
    version: "1",
    ...overrides,
  };
  for (const [key, value] of Object.entries(values)) {
    formData.set(key, value);
  }
  return formData;
}

function formWithAttachmentIds(attachmentIds: string[]): FormData {
  const formData = form();
  for (const attachmentId of attachmentIds) {
    formData.append("attachmentIds", attachmentId);
  }
  return formData;
}

function sentMessage(visibility: "public" | "internal" = "public") {
  return {
    id: MESSAGE_ID,
    body: BODY,
    createdAt: "2026-12-13T12:00:00.000Z",
    visibility,
    author: { displayName: "Agent", isDeleted: false },
  };
}

beforeEach(() => {
  vi.clearAllMocks();
  mocks.requireUser.mockResolvedValue(user);
  mocks.resolveOrganizationForClaims.mockResolvedValue(resolvedOrganization());
  mocks.createReply.mockResolvedValue({
    message: sentMessage(),
    reopened: false,
  });
});

describe("replyAction success", () => {
  it("sends with the resolved organisation, revalidates and returns the message", async () => {
    const state = await replyAction(idle, form({ body: `  ${BODY}  ` }));

    expect(state).toEqual({
      status: "sent",
      messageId: MESSAGE_ID,
      visibility: "public",
      reopened: false,
    });

    expect(mocks.requireUser).toHaveBeenCalledTimes(1);
    expect(mocks.resolveOrganizationForClaims).toHaveBeenCalledWith(
      { sub: user.id, claims: { sub: user.id } },
      "northwind",
    );
    expect(mocks.createReply).toHaveBeenCalledWith(
      { sub: user.id, claims: { sub: user.id } },
      ORGANIZATION_ID,
      TICKET_ID,
      {
        body: BODY,
        visibility: "public",
        idempotencyKey: IDEMPOTENCY_KEY,
        version: 1,
      },
    );
    // The client-sent organisation id is ignored; only the resolved id is used.
    expect(mocks.createReply).not.toHaveBeenCalledWith(
      expect.anything(),
      OTHER_ORGANIZATION_ID,
      expect.anything(),
      expect.anything(),
    );
    expect(mocks.revalidatePath).toHaveBeenCalledWith(
      "/o/[orgSlug]/tickets/[ticketNumber]",
      "page",
    );
    expect(mocks.revalidatePath).toHaveBeenCalledWith(
      "/o/[orgSlug]/tickets",
      "page",
    );
  });

  it("returns the reopened flag for a reply that reopened the ticket", async () => {
    mocks.createReply.mockResolvedValue({
      message: sentMessage(),
      reopened: true,
    });

    const state = await replyAction(idle, form());

    expect(state).toEqual({
      status: "sent",
      messageId: MESSAGE_ID,
      visibility: "public",
      reopened: true,
    });
  });

  it("passes a retried replay through as the same success shape", async () => {
    const first = await replyAction(idle, form());
    const retry = await replyAction(idle, form());

    expect(retry).toEqual(first);
    expect(retry).toEqual({
      status: "sent",
      messageId: MESSAGE_ID,
      visibility: "public",
      reopened: false,
    });
    expect(mocks.createReply).toHaveBeenNthCalledWith(
      1,
      { sub: user.id, claims: { sub: user.id } },
      ORGANIZATION_ID,
      TICKET_ID,
      expect.objectContaining({ idempotencyKey: IDEMPOTENCY_KEY }),
    );
    expect(mocks.createReply).toHaveBeenNthCalledWith(
      2,
      { sub: user.id, claims: { sub: user.id } },
      ORGANIZATION_ID,
      TICKET_ID,
      expect.objectContaining({ idempotencyKey: IDEMPOTENCY_KEY }),
    );
  });

  it("returns an internal note's visibility", async () => {
    mocks.createReply.mockResolvedValue({
      message: sentMessage("internal"),
      reopened: false,
    });

    const state = await replyAction(idle, form({ visibility: "internal" }));

    expect(state).toEqual({
      status: "sent",
      messageId: MESSAGE_ID,
      visibility: "internal",
      reopened: false,
    });
  });
});

describe("replyAction attachmentIds", () => {
  it("reads repeated attachmentIds fields into the createReply input", async () => {
    const attachmentA = "a1500000-0000-4000-8000-000000000001";
    const attachmentB = "a1500000-0000-4000-8000-000000000002";
    const formData = formWithAttachmentIds([attachmentA, attachmentB]);

    const state = await replyAction(idle, formData);

    expect(state).toEqual({
      status: "sent",
      messageId: MESSAGE_ID,
      visibility: "public",
      reopened: false,
    });
    expect(mocks.createReply).toHaveBeenCalledWith(
      { sub: user.id, claims: { sub: user.id } },
      ORGANIZATION_ID,
      TICKET_ID,
      {
        body: BODY,
        visibility: "public",
        idempotencyKey: IDEMPOTENCY_KEY,
        version: 1,
        attachmentIds: [attachmentA, attachmentB],
      },
    );
  });

  it("rejects malformed attachmentIds before authenticating and preserves values", async () => {
    const malformed = formWithAttachmentIds(["not-a-uuid"]);
    const state = await replyAction(idle, malformed);
    expect(state).toMatchObject({
      status: "error",
      code: "validation",
      notice: "Check your reply and try again.",
      fieldErrors: {},
      values: {
        body: BODY,
        visibility: "public",
        idempotencyKey: IDEMPOTENCY_KEY,
      },
    });
    expect(mocks.requireUser).not.toHaveBeenCalled();
    expect(mocks.createReply).not.toHaveBeenCalled();
  });

  it("rejects more than five attachmentIds before authenticating", async () => {
    const tooMany = formWithAttachmentIds(
      Array.from(
        { length: 6 },
        (_, index) => `a1500000-0000-4000-8000-00000000000${index}`,
      ),
    );
    const state = await replyAction(idle, tooMany);
    expect(state).toMatchObject({
      status: "error",
      code: "validation",
      notice: "Check your reply and try again.",
      fieldErrors: {},
    });
    expect(mocks.requireUser).not.toHaveBeenCalled();
    expect(mocks.createReply).not.toHaveBeenCalled();
  });

  it.each([
    new AttachmentRejectedError("too-many"),
    new AttachmentRejectedError("total-size"),
    new ValidationError({ code: "invalid_reply" }),
  ])(
    "maps a send-time attachment rejection to the validation notice (%s)",
    async (error) => {
      mocks.createReply.mockRejectedValue(error);
      const state = await replyAction(idle, form({ body: "Keep my draft" }));
      expect(state).toEqual({
        status: "error",
        code: "validation",
        notice: "Check your reply and try again.",
        fieldErrors: {},
        values: {
          body: "Keep my draft",
          visibility: "public",
          idempotencyKey: IDEMPOTENCY_KEY,
        },
      });
      expect(mocks.revalidatePath).not.toHaveBeenCalled();
    },
  );

  it("treats a send losing the bind race to removal as a recoverable validation error", async () => {
    // bindAttachmentsInTransaction throws this when the row is no longer
    // pending (a concurrent removal won), so the user must be able to retry.
    mocks.createReply.mockRejectedValue(
      new AttachmentRejectedError(
        "signature",
        "Attachment is not ready to bind",
      ),
    );

    const state = await replyAction(
      idle,
      form({ body: "  Keep my raced draft  " }),
    );

    expect(state).toEqual({
      status: "error",
      code: "validation",
      notice: "Check your reply and try again.",
      fieldErrors: {},
      values: {
        body: "  Keep my raced draft  ",
        visibility: "public",
        idempotencyKey: IDEMPOTENCY_KEY,
      },
    });
    expect(mocks.revalidatePath).not.toHaveBeenCalled();
  });
});

describe("replyAction closed notices", () => {
  it("uses the customer notice when a customer's reply hits a closed ticket", async () => {
    mocks.createReply.mockRejectedValue(
      new ConflictError({ code: "ticket_closed" }),
    );

    const state = await replyAction(idle, form({ body: "  My raw reply  " }));

    expect(state).toEqual({
      status: "error",
      code: "closed",
      notice: "This request is closed. Staff can reopen it.",
      fieldErrors: {},
      values: {
        body: "  My raw reply  ",
        visibility: "public",
        idempotencyKey: IDEMPOTENCY_KEY,
      },
    });
  });

  it("uses the staff notice when a staff reply hits a closed ticket", async () => {
    mocks.resolveOrganizationForClaims.mockResolvedValue(
      resolvedOrganization("owner"),
    );
    mocks.createReply.mockRejectedValue(
      new ConflictError({ code: "ticket_closed" }),
    );

    const state = await replyAction(idle, form());

    expect(state).toMatchObject({
      status: "error",
      code: "closed",
      notice: "This ticket is closed. Reopen it to reply.",
    });
  });
});

describe("replyAction version conflicts", () => {
  it("maps a staff version conflict with the exact notice, body and preserved values", async () => {
    mocks.resolveOrganizationForClaims.mockResolvedValue(
      resolvedOrganization("owner"),
    );
    mocks.createReply.mockRejectedValue(new VersionConflictError());

    const state = await replyAction(
      idle,
      form({ body: "  Keep my staff draft  " }),
    );

    expect(state).toEqual({
      status: "error",
      code: "conflict",
      notice: "This ticket changed while you were working",
      body: "A teammate updated the ticket after you opened it. Review the latest before you send your reply.",
      fieldErrors: {},
      values: {
        body: "  Keep my staff draft  ",
        visibility: "public",
        idempotencyKey: IDEMPOTENCY_KEY,
      },
    });
    expect(mocks.revalidatePath).not.toHaveBeenCalled();
  });

  it("maps a customer version conflict with the customer notice, body and preserved values", async () => {
    mocks.resolveOrganizationForClaims.mockResolvedValue(
      resolvedOrganization("customer"),
    );
    mocks.createReply.mockRejectedValue(new VersionConflictError());

    const state = await replyAction(
      idle,
      form({ body: "  Keep my request draft  " }),
    );

    expect(state).toEqual({
      status: "error",
      code: "conflict",
      notice: "This request changed while you were working",
      body: "Staff updated your request after you opened it. Review the latest before you send your reply.",
      fieldErrors: {},
      values: {
        body: "  Keep my request draft  ",
        visibility: "public",
        idempotencyKey: IDEMPOTENCY_KEY,
      },
    });
    expect(mocks.revalidatePath).not.toHaveBeenCalled();
  });

  it("leaves body undefined on non-conflict errors", async () => {
    mocks.createReply.mockRejectedValue(
      new ConflictError({ code: "ticket_closed" }),
    );

    const state = await replyAction(idle, form({ body: "  Keep me  " }));

    expect(state).toEqual({
      status: "error",
      code: "closed",
      notice: "This request is closed. Staff can reopen it.",
      fieldErrors: {},
      values: {
        body: "  Keep me  ",
        visibility: "public",
        idempotencyKey: IDEMPOTENCY_KEY,
      },
    });
    expect((state as { body?: string }).body).toBeUndefined();
  });
});

describe("replyAction error mappings", () => {
  it.each([
    [0, "1 minute"],
    [60, "1 minute"],
    [61, "2 minutes"],
    [150, "3 minutes"],
    [3600, "60 minutes"],
  ])(
    "formats a %i-second rate limit as %s with a full stop",
    async (seconds, minutes) => {
      mocks.createReply.mockRejectedValue(
        new RateLimitError({ code: "rate_limit" }, seconds),
      );

      const state = await replyAction(idle, form({ body: "  Keep this  " }));

      expect(state).toEqual({
        status: "error",
        code: "rate-limit",
        notice: `You've reached the reply limit. Try again in ${minutes}.`,
        fieldErrors: {},
        values: {
          body: "  Keep this  ",
          visibility: "public",
          idempotencyKey: IDEMPOTENCY_KEY,
        },
      });
    },
  );

  it("returns the validation field errors without authenticating", async () => {
    const state = await replyAction(idle, form({ body: "   " }));

    expect(state).toMatchObject({
      status: "error",
      code: "validation",
      fieldErrors: { body: "Enter a reply." },
      values: {
        body: "   ",
        visibility: "public",
        idempotencyKey: IDEMPOTENCY_KEY,
      },
    });
    expect(mocks.requireUser).not.toHaveBeenCalled();
    expect(mocks.createReply).not.toHaveBeenCalled();
    expect(mocks.revalidatePath).not.toHaveBeenCalled();
  });

  it("rejects an oversized reply and a malformed ticket id as validation", async () => {
    const oversized = await replyAction(
      idle,
      form({ body: "a".repeat(10_001) }),
    );
    expect(oversized).toMatchObject({
      status: "error",
      code: "validation",
      fieldErrors: {
        body: "Keep the reply to 10,000 characters or fewer.",
      },
    });

    const malformedTicket = await replyAction(
      idle,
      form({ ticketId: "not-a-uuid" }),
    );
    expect(malformedTicket).toMatchObject({
      status: "error",
      code: "validation",
    });

    const malformedVisibility = await replyAction(
      idle,
      form({ visibility: "friends" }),
    );
    expect(malformedVisibility).toMatchObject({
      status: "error",
      code: "validation",
    });
    expect(mocks.createReply).not.toHaveBeenCalled();
  });

  it("rejects missing or malformed versions as validation before authenticating", async () => {
    for (const version of ["", "0", "1.5", "not-a-number"]) {
      const state = await replyAction(idle, form({ version }));
      expect(state).toMatchObject({
        status: "error",
        code: "validation",
      });
    }
    expect(mocks.requireUser).not.toHaveBeenCalled();
    expect(mocks.createReply).not.toHaveBeenCalled();
    expect(mocks.revalidatePath).not.toHaveBeenCalled();
  });

  it("maps an expired session", async () => {
    mocks.requireUser.mockRejectedValue(new UnauthenticatedError());

    const state = await replyAction(idle, form({ visibility: "internal" }));

    expect(state).toEqual({
      status: "error",
      code: "unauthenticated",
      notice: SESSION_EXPIRED_NOTICE,
      fieldErrors: {},
      values: {
        body: BODY,
        visibility: "internal",
        idempotencyKey: IDEMPOTENCY_KEY,
      },
    });
    expect(mocks.createReply).not.toHaveBeenCalled();
  });

  it("maps forbidden to the visibility-specific send failure", async () => {
    mocks.createReply.mockRejectedValue(new ForbiddenError());

    const publicState = await replyAction(idle, form());
    expect(publicState).toMatchObject({
      status: "error",
      code: "forbidden",
      notice: PUBLIC_FAILURE_NOTICE,
    });

    const internalState = await replyAction(
      idle,
      form({ visibility: "internal" }),
    );
    expect(internalState).toMatchObject({
      status: "error",
      code: "forbidden",
      notice: INTERNAL_FAILURE_NOTICE,
    });
  });

  it("maps not-found and unexpected failures to unknown with the send failure", async () => {
    mocks.createReply.mockRejectedValue(new NotFoundError());
    const notFound = await replyAction(idle, form());
    expect(notFound).toMatchObject({
      status: "error",
      code: "unknown",
      notice: PUBLIC_FAILURE_NOTICE,
    });

    mocks.createReply.mockRejectedValue(new Error("boom"));
    const unexpected = await replyAction(
      idle,
      form({ visibility: "internal" }),
    );
    expect(unexpected).toMatchObject({
      status: "error",
      code: "unknown",
      notice: INTERNAL_FAILURE_NOTICE,
    });
  });

  it("maps a caller without an active membership instead of writing", async () => {
    mocks.resolveOrganizationForClaims.mockResolvedValue(null);

    const state = await replyAction(idle, form());

    expect(state).toMatchObject({
      status: "error",
      code: "forbidden",
      notice: PUBLIC_FAILURE_NOTICE,
      values: {
        body: BODY,
        visibility: "public",
        idempotencyKey: IDEMPOTENCY_KEY,
      },
    });
    expect(mocks.createReply).not.toHaveBeenCalled();
  });
});
