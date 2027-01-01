import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  AttachmentRejectedError,
  ForbiddenError,
  RateLimitError,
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

import { createTicketAction } from "@/features/tickets/actions";

const user = {
  id: "f1000000-0000-4000-8000-000000000001",
  email: "customer@example.test",
  user_metadata: { full_name: "Customer" },
};

const ORGANIZATION_ID = "f1100000-0000-4000-8000-000000000001";
const OTHER_ORGANIZATION_ID = "f1100000-0000-4000-8000-000000000099";
const TICKET_ID = "f1200000-0000-4000-8000-000000000001";
const IDEMPOTENCY_KEY = "f1300000-0000-4000-8000-000000000001";
const SUBJECT = "The invoice is wrong";
const DESCRIPTION = "The amount on the last invoice is incorrect.";

const resolvedOrganization = {
  organization: { id: ORGANIZATION_ID, name: "Northwind", slug: "northwind" },
  membership: { role: "customer" as const, status: "active" as const },
  requestedSlug: "northwind",
};

const idle = { status: "idle" } as const;

function form(overrides: Record<string, string> = {}): FormData {
  const formData = new FormData();
  const values = {
    orgSlug: "northwind",
    organizationId: OTHER_ORGANIZATION_ID,
    subject: SUBJECT,
    description: DESCRIPTION,
    idempotencyKey: IDEMPOTENCY_KEY,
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

beforeEach(() => {
  vi.clearAllMocks();
  mocks.requireUser.mockResolvedValue(user);
  mocks.resolveOrganizationForClaims.mockResolvedValue(resolvedOrganization);
  mocks.createTicket.mockResolvedValue({
    id: TICKET_ID,
    number: 7,
    subject: SUBJECT,
    status: "open",
    createdAt: new Date("2026-12-12T12:00:00.000Z"),
  });
  mocks.redirect.mockImplementation(() => {
    throw new Error("NEXT_REDIRECT");
  });
});

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("createTicketAction", () => {
  it("creates with the resolved organisation, revalidates and redirects on success", async () => {
    await expect(createTicketAction(idle, form())).rejects.toThrow(
      "NEXT_REDIRECT",
    );

    expect(mocks.requireUser).toHaveBeenCalledTimes(1);
    expect(mocks.resolveOrganizationForClaims).toHaveBeenCalledWith(
      { sub: user.id, claims: { sub: user.id } },
      "northwind",
    );
    expect(mocks.createTicket).toHaveBeenCalledWith(
      { sub: user.id, claims: { sub: user.id } },
      ORGANIZATION_ID,
      {
        subject: SUBJECT,
        description: DESCRIPTION,
        idempotencyKey: IDEMPOTENCY_KEY,
      },
    );
    // The client-sent organisation id is ignored; only the resolved id is used.
    expect(mocks.createTicket).not.toHaveBeenCalledWith(
      expect.anything(),
      OTHER_ORGANIZATION_ID,
      expect.anything(),
    );
    expect(mocks.revalidatePath).toHaveBeenCalledWith(
      "/o/[orgSlug]/tickets",
      "page",
    );
    expect(mocks.redirect).toHaveBeenCalledWith("/o/northwind/tickets/7");

    expect(mocks.createTicket.mock.invocationCallOrder[0]).toBeLessThan(
      mocks.revalidatePath.mock.invocationCallOrder[0],
    );
    expect(mocks.revalidatePath.mock.invocationCallOrder[0]).toBeLessThan(
      mocks.redirect.mock.invocationCallOrder[0],
    );

    const redirectTarget = mocks.redirect.mock.calls[0][0] as string;
    expect(redirectTarget.startsWith("/o/northwind/tickets/7")).toBe(true);
    expect(redirectTarget).not.toContain(IDEMPOTENCY_KEY);
  });

  it("returns the locked field errors and preserves every value", async () => {
    const state = await createTicketAction(
      idle,
      form({ subject: "   ", description: "" }),
    );

    expect(state).toMatchObject({
      status: "error",
      code: "validation",
      fieldErrors: {
        subject: "Enter a subject.",
        description: "Enter a description.",
      },
      values: {
        subject: "   ",
        description: "",
        idempotencyKey: IDEMPOTENCY_KEY,
      },
    });
    expect(mocks.requireUser).not.toHaveBeenCalled();
    expect(mocks.createTicket).not.toHaveBeenCalled();
    expect(mocks.revalidatePath).not.toHaveBeenCalled();
    expect(mocks.redirect).not.toHaveBeenCalled();
  });

  it("returns the oversized field errors and the summary notice", async () => {
    const state = await createTicketAction(
      idle,
      form({
        subject: "a".repeat(201),
        description: "a".repeat(10_001),
      }),
    );

    expect(state).toMatchObject({
      status: "error",
      code: "validation",
      fieldErrors: {
        subject: "Keep the subject to 200 characters or fewer.",
        description: "Keep the description to 10,000 characters or fewer.",
      },
      notice: "Check your request and try again.",
    });
    expect(mocks.createTicket).not.toHaveBeenCalled();
  });

  it("rejects a malformed idempotency key before requiring a session", async () => {
    const state = await createTicketAction(
      idle,
      form({ idempotencyKey: "not-a-uuid" }),
    );

    expect(state).toMatchObject({
      status: "error",
      code: "validation",
      values: { idempotencyKey: "not-a-uuid" },
    });
    expect(mocks.requireUser).not.toHaveBeenCalled();
    expect(mocks.createTicket).not.toHaveBeenCalled();
  });

  it("maps an expired session and preserves the values", async () => {
    mocks.requireUser.mockRejectedValue(new UnauthenticatedError());

    const state = await createTicketAction(idle, form());

    expect(state).toMatchObject({
      status: "error",
      code: "unauthenticated",
      notice: "Your session has expired. Sign in again and try again.",
      values: {
        subject: SUBJECT,
        description: DESCRIPTION,
        idempotencyKey: IDEMPOTENCY_KEY,
      },
    });
    expect(mocks.createTicket).not.toHaveBeenCalled();
    expect(mocks.revalidatePath).not.toHaveBeenCalled();
    expect(mocks.redirect).not.toHaveBeenCalled();
  });

  it("maps a staff viewer or an unresolved organisation to forbidden", async () => {
    mocks.resolveOrganizationForClaims.mockResolvedValueOnce({
      ...resolvedOrganization,
      membership: { role: "agent", status: "active" },
    });

    const staffState = await createTicketAction(idle, form());
    expect(staffState).toMatchObject({
      status: "error",
      code: "forbidden",
      notice:
        "Your request could not be created. Nothing was created. Try again.",
    });
    expect(mocks.createTicket).not.toHaveBeenCalled();

    mocks.resolveOrganizationForClaims.mockResolvedValueOnce(null);
    const missingState = await createTicketAction(idle, form());
    expect(missingState.status).toBe("error");
    if (missingState.status !== "error") {
      throw new Error("expected an error state");
    }
    expect(missingState.code).toBe("forbidden");
    expect(missingState.values.idempotencyKey).toBe(IDEMPOTENCY_KEY);
  });

  it("maps a forbidden mutation without losing the values or revalidating", async () => {
    mocks.createTicket.mockRejectedValue(new ForbiddenError());

    const state = await createTicketAction(idle, form());

    expect(state).toMatchObject({
      status: "error",
      code: "forbidden",
      notice:
        "Your request could not be created. Nothing was created. Try again.",
      values: {
        subject: SUBJECT,
        description: DESCRIPTION,
        idempotencyKey: IDEMPOTENCY_KEY,
      },
    });
    expect(mocks.revalidatePath).not.toHaveBeenCalled();
    expect(mocks.redirect).not.toHaveBeenCalled();
  });

  it.each([
    [0, "1 minute"],
    [60, "1 minute"],
    [61, "2 minutes"],
    [120, "2 minutes"],
    [3600, "60 minutes"],
  ])(
    "maps a %i-second rate limit to %s and preserves the values",
    async (seconds, minutes) => {
      mocks.createTicket.mockRejectedValue(
        new RateLimitError({ code: "rate_limit" }, seconds),
      );

      const state = await createTicketAction(idle, form());

      expect(state).toMatchObject({
        status: "error",
        code: "rate-limit",
        notice: `You've reached the request limit. Try again in ${minutes}.`,
        values: {
          subject: SUBJECT,
          description: DESCRIPTION,
          idempotencyKey: IDEMPOTENCY_KEY,
        },
      });
      expect(mocks.revalidatePath).not.toHaveBeenCalled();
      expect(mocks.redirect).not.toHaveBeenCalled();
    },
  );

  it("reads repeated attachmentIds fields into the create input", async () => {
    const attachmentA = "f1400000-0000-4000-8000-000000000001";
    const attachmentB = "f1400000-0000-4000-8000-000000000002";
    const formData = formWithAttachmentIds([attachmentA, attachmentB]);

    await expect(createTicketAction(idle, formData)).rejects.toThrow(
      "NEXT_REDIRECT",
    );

    expect(mocks.createTicket).toHaveBeenCalledWith(
      { sub: user.id, claims: { sub: user.id } },
      ORGANIZATION_ID,
      {
        subject: SUBJECT,
        description: DESCRIPTION,
        idempotencyKey: IDEMPOTENCY_KEY,
        attachmentIds: [attachmentA, attachmentB],
      },
    );
  });

  it("rejects malformed attachmentIds as validation before auth and preserves values", async () => {
    const malformed = formWithAttachmentIds(["not-a-uuid"]);
    const state = await createTicketAction(idle, malformed);
    expect(state).toEqual({
      status: "error",
      code: "validation",
      notice: "Check your request and try again.",
      fieldErrors: {},
      values: {
        subject: SUBJECT,
        description: DESCRIPTION,
        idempotencyKey: IDEMPOTENCY_KEY,
      },
    });
    expect(mocks.requireUser).not.toHaveBeenCalled();
    expect(mocks.createTicket).not.toHaveBeenCalled();

    const tooMany = formWithAttachmentIds(
      Array.from(
        { length: 6 },
        (_, index) => `f1400000-0000-4000-8000-00000000000${index}`,
      ),
    );
    const tooManyState = await createTicketAction(idle, tooMany);
    expect(tooManyState).toMatchObject({
      status: "error",
      code: "validation",
      notice: "Check your request and try again.",
      fieldErrors: {},
    });
    expect(mocks.requireUser).not.toHaveBeenCalled();
  });

  it.each([
    new AttachmentRejectedError("too-many"),
    new AttachmentRejectedError("total-size"),
    new ValidationError({ code: "attachment_rejected" }),
  ])(
    "maps a send-time attachment rejection to the validation state (%s)",
    async (error) => {
      mocks.createTicket.mockRejectedValue(error);

      const state = await createTicketAction(idle, form());

      expect(state).toEqual({
        status: "error",
        code: "validation",
        notice: "Check your request and try again.",
        fieldErrors: {},
        values: {
          subject: SUBJECT,
          description: DESCRIPTION,
          idempotencyKey: IDEMPOTENCY_KEY,
        },
      });
      expect(mocks.revalidatePath).not.toHaveBeenCalled();
      expect(mocks.redirect).not.toHaveBeenCalled();
    },
  );

  it("maps an unknown failure to the generic notice and writes nothing", async () => {
    mocks.createTicket.mockRejectedValue(new Error("boom"));

    const state = await createTicketAction(idle, form());

    expect(state).toMatchObject({
      status: "error",
      code: "unknown",
      notice:
        "Your request could not be created. Nothing was created. Try again.",
      values: {
        subject: SUBJECT,
        description: DESCRIPTION,
        idempotencyKey: IDEMPOTENCY_KEY,
      },
    });
    expect(mocks.revalidatePath).not.toHaveBeenCalled();
    expect(mocks.redirect).not.toHaveBeenCalled();
  });
});
