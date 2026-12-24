import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  ConflictError,
  IneligibleAssigneeError,
  InvalidTicketChangeError,
  ValidationError,
  VersionConflictError,
} from "@/lib/observability/errors";
import { resolveMessage } from "@/lib/i18n/error-message";
import { getActionTranslator } from "@/lib/i18n/server";
import type {
  DbTransaction,
  VerifiedClaims,
} from "@/lib/db/with-user-transaction";
import {
  fieldErrorCodesFromIssues,
  resolveTicketNotice,
  TICKETS_MESSAGE_KEYS,
} from "@/features/tickets/messages";
import { createTicketInputSchema } from "@/features/tickets/schemas";
import { createTestTranslator } from "@/tests/support/i18n";

const mocks = vi.hoisted(() => ({ withUserTransaction: vi.fn() }));

vi.mock("@/lib/db/with-user-transaction", () => ({
  withUserTransaction: mocks.withUserTransaction,
}));

import {
  assignTicket,
  createTicket,
  updateTicket,
} from "@/features/tickets/mutations";

const USER_ID = "d1000000-0000-4000-8000-000000000001";
const AGENT_ID = "d2000000-0000-4000-8000-000000000001";
const ORGANIZATION_ID = "d1100000-0000-4000-8000-000000000001";
const TICKET_ID = "d1200000-0000-4000-8000-000000000001";
const IDEMPOTENCY_KEY = "d1300000-0000-4000-8000-000000000001";

const CLAIMS: VerifiedClaims = {
  sub: USER_ID,
  claims: { sub: USER_ID },
};

const t = createTestTranslator("en-GB");

function fakeTransaction(results: unknown[][]) {
  let index = 0;
  return { execute: vi.fn(async () => results[index++] ?? []) };
}

function arrange(results: unknown[][]): void {
  const tx = fakeTransaction(results);
  mocks.withUserTransaction.mockImplementation(
    async (
      _claims: VerifiedClaims | null,
      fn: (transaction: DbTransaction) => Promise<unknown>,
    ) => fn(tx as unknown as DbTransaction),
  );
}

async function capture(
  promise: Promise<unknown>,
): Promise<Error & { code?: string }> {
  try {
    await promise;
  } catch (error) {
    return error as Error & { code?: string };
  }
  throw new Error("expected the promise to reject");
}

const TICKET_ROW = {
  id: TICKET_ID,
  version: 2,
  assignee_user_id: null,
  status: "open",
  priority: "normal",
  resolved_at: null,
  closed_at: null,
};

beforeEach(() => {
  vi.clearAllMocks();
  mocks.withUserTransaction.mockReset();
});

describe("ticket message contract", () => {
  it.each(Object.entries(TICKETS_MESSAGE_KEYS))(
    "resolves %s to non-empty English",
    (code, key) => {
      const params = code === "rate_limit" ? { minutes: 2 } : undefined;
      expect(t(key, params)).not.toBe("");
    },
  );

  it.each([
    [
      "assignment_failed",
      {
        title: "The assignee could not be changed",
        body: "Nothing was changed. Try again.",
      },
    ],
    [
      "unauthenticated",
      {
        title: "Your session has expired. Sign in again and try again.",
        body: "",
        action: "sign-in",
      },
    ],
    [
      "ineligible",
      {
        title: "That member is no longer eligible",
        body: "Nothing was changed. Choose another assignee.",
      },
    ],
    [
      "assign_conflict",
      {
        title: "This ticket changed while you were working",
        body: "Review the latest before changing the assignee.",
        action: "review-latest",
      },
    ],
    [
      "update_failed",
      {
        title: "The ticket could not be updated",
        body: "Nothing was changed. Try again.",
      },
    ],
    [
      "status_failed",
      {
        title: "The status could not be changed",
        body: "Nothing was changed. Try again.",
      },
    ],
    [
      "priority_failed",
      {
        title: "The priority could not be changed",
        body: "Nothing was changed. Try again.",
      },
    ],
    [
      "update_conflict",
      {
        title: "This ticket changed while you were working",
        body: "A teammate updated the ticket after you opened it. Review the latest before making changes.",
        action: "review-latest",
      },
    ],
  ] as const)("resolves the structured %s notice", (code, expected) => {
    expect(resolveTicketNotice(t, code)).toEqual(expected);
  });

  it("resolves English through the Vitest seam alias", async () => {
    const seam = await getActionTranslator();

    expect(resolveMessage(seam, TICKETS_MESSAGE_KEYS, "subject_required")).toBe(
      "Enter a subject.",
    );
    expect(
      resolveMessage(seam, TICKETS_MESSAGE_KEYS, "rate_limit", { minutes: 1 }),
    ).toBe("You've reached the request limit. Try again in 1 minute.");
  });
});

describe("field error mapping", () => {
  it("maps schema issues to stable field codes without message text", () => {
    const parsed = createTicketInputSchema.safeParse({
      subject: "",
      description: "",
      idempotencyKey: IDEMPOTENCY_KEY,
    });
    if (parsed.success) {
      throw new Error("expected invalid input");
    }

    expect(fieldErrorCodesFromIssues(parsed.error.issues)).toEqual({
      subject: "subject_required",
      description: "description_required",
    });
  });

  it("maps oversized fields to their too-long codes", () => {
    const parsed = createTicketInputSchema.safeParse({
      subject: "a".repeat(201),
      description: "a".repeat(10_001),
      idempotencyKey: IDEMPOTENCY_KEY,
    });
    if (parsed.success) {
      throw new Error("expected invalid input");
    }

    expect(fieldErrorCodesFromIssues(parsed.error.issues)).toEqual({
      subject: "subject_too_long",
      description: "description_too_long",
    });
  });
});

describe("coded mutation errors", () => {
  it("throws a coded validation error for an invalid ticket id", async () => {
    const error = await capture(
      assignTicket(CLAIMS, ORGANIZATION_ID, "not-a-uuid", {
        assigneeUserId: AGENT_ID,
        version: 1,
      }),
    );

    expect(error).toBeInstanceOf(ValidationError);
    expect(error.code).toBe("invalid_ticket_id");
    expect(mocks.withUserTransaction).not.toHaveBeenCalled();
  });

  it("throws a coded validation error for an invalid assignment input", async () => {
    const error = await capture(
      assignTicket(CLAIMS, ORGANIZATION_ID, TICKET_ID, {
        assigneeUserId: AGENT_ID,
        version: 0,
      }),
    );

    expect(error).toBeInstanceOf(ValidationError);
    expect(error.code).toBe("invalid_ticket_id");
    expect(mocks.withUserTransaction).not.toHaveBeenCalled();
  });

  it.each([
    [
      "subject",
      { subject: " ", description: "The amount is wrong." },
      "subject_required",
    ],
    [
      "description",
      { subject: "Invoice", description: " " },
      "description_required",
    ],
  ] as const)(
    "throws the stable %s code from the create schema",
    async (_field, input, code) => {
      const error = await capture(
        createTicket(CLAIMS, ORGANIZATION_ID, {
          ...input,
          idempotencyKey: IDEMPOTENCY_KEY,
        }),
      );

      expect(error).toBeInstanceOf(ValidationError);
      expect(error.code).toBe(code);
      expect(mocks.withUserTransaction).not.toHaveBeenCalled();
    },
  );

  it("keeps assignment conflicts a plain ConflictError with the assign code", async () => {
    arrange([
      [{ id: USER_ID }],
      [{ role: "admin", status: "active" }],
      [],
      [],
      [TICKET_ROW],
    ]);

    const error = await capture(
      assignTicket(CLAIMS, ORGANIZATION_ID, TICKET_ID, {
        assigneeUserId: AGENT_ID,
        version: 3,
      }),
    );

    expect(error).toBeInstanceOf(ConflictError);
    expect(error).not.toBeInstanceOf(VersionConflictError);
    expect(error.code).toBe("assign_version_conflict");
  });

  it("keeps stale updates a VersionConflictError with the version code", async () => {
    arrange([
      [{ id: USER_ID }],
      [{ role: "agent", status: "active" }],
      [],
      [TICKET_ROW],
    ]);

    const error = await capture(
      updateTicket(CLAIMS, ORGANIZATION_ID, TICKET_ID, {
        field: "status",
        status: "in_progress",
        version: 3,
      }),
    );

    expect(error).toBeInstanceOf(VersionConflictError);
    expect(error).toBeInstanceOf(ConflictError);
    expect(error.code).toBe("version_conflict");
  });

  it("throws a coded ineligible-assignee error", async () => {
    arrange([
      [{ id: USER_ID }],
      [{ role: "admin", status: "active" }],
      [],
      [
        {
          role: "customer",
          status: "active",
          display_name: "Customer",
          is_deleted: false,
        },
      ],
      [TICKET_ROW],
    ]);

    const error = await capture(
      assignTicket(CLAIMS, ORGANIZATION_ID, TICKET_ID, {
        assigneeUserId: AGENT_ID,
        version: 2,
      }),
    );

    expect(error).toBeInstanceOf(IneligibleAssigneeError);
    expect(error.code).toBe("ineligible_assignee");
  });

  it("throws a coded invalid-change error for a disallowed transition", async () => {
    arrange([
      [{ id: USER_ID }],
      [{ role: "agent", status: "active" }],
      [],
      [TICKET_ROW],
    ]);

    const error = await capture(
      updateTicket(CLAIMS, ORGANIZATION_ID, TICKET_ID, {
        field: "status",
        status: "closed",
        version: 2,
      }),
    );

    expect(error).toBeInstanceOf(InvalidTicketChangeError);
    expect(error.code).toBe("invalid_ticket_change");
  });
});
