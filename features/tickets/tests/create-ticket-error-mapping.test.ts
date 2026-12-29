import { beforeEach, describe, expect, it, vi } from "vitest";
import { AttachmentRejectedError } from "@/lib/observability/errors";

const mocks = vi.hoisted(() => ({
  withUserTransaction: vi.fn(),
}));

vi.mock("@/lib/db/with-user-transaction", () => ({
  withUserTransaction: mocks.withUserTransaction,
}));
vi.mock("@/lib/rate-limit", () => ({
  consumeRateLimit: vi.fn(),
  TICKET_CREATE_RATE_LIMIT: {},
}));

import { createTicket } from "@/features/tickets/mutations";

const CLAIMS = {
  sub: "f1000000-0000-4000-8000-000000000001",
  claims: { sub: "f1000000-0000-4000-8000-000000000001" },
};
const ORG_ID = "f1100000-0000-4000-8000-000000000001";

beforeEach(() => {
  vi.clearAllMocks();
});

const TICKET_INPUT = {
  subject: "Hello",
  description: "World",
  idempotencyKey: "f1300000-0000-4000-8000-000000000001",
};

describe("createTicket error mapping", () => {
  it("replays on the idempotency index 23505 from a plain-object cause", async () => {
    const dbError = Object.assign(new Error("insert failed"), {
      cause: {
        code: "23505",
        constraint: "tickets_idempotency_idx",
        message: "duplicate key",
      },
    });
    const execute = vi
      .fn()
      .mockResolvedValueOnce([{ id: CLAIMS.sub }])
      .mockResolvedValueOnce([]);
    mocks.withUserTransaction
      .mockRejectedValueOnce(dbError)
      .mockImplementationOnce(
        async (
          _claims: unknown,
          fn: (tx: { execute: typeof execute }) => unknown,
        ) => fn({ execute }),
      );

    const error = await createTicket(CLAIMS, ORG_ID, TICKET_INPUT).then(
      () => null,
      (e: unknown) => e,
    );

    expect(error).toBe(dbError);
    expect(mocks.withUserTransaction).toHaveBeenCalledTimes(2);
    expect(execute).toHaveBeenCalledTimes(2);
  });

  it("does not replay on a different 23505 constraint", async () => {
    const dbError = Object.assign(new Error("insert failed"), {
      cause: {
        code: "23505",
        constraint: "tickets_other_idx",
        message: "duplicate key",
      },
    });
    mocks.withUserTransaction.mockRejectedValue(dbError);

    const error = await createTicket(CLAIMS, ORG_ID, TICKET_INPUT).then(
      () => null,
      (e: unknown) => e,
    );

    expect(error).toBe(dbError);
    expect(mocks.withUserTransaction).toHaveBeenCalledTimes(1);
  });

  it("rethrows errors with non-object causes", async () => {
    const dbError = Object.assign(new Error("insert failed"), {
      cause: "not-an-object",
    });
    mocks.withUserTransaction.mockRejectedValue(dbError);

    const error = await createTicket(CLAIMS, ORG_ID, TICKET_INPUT).then(
      () => null,
      (e: unknown) => e,
    );

    expect(error).toBe(dbError);
  });

  it("does not remap a non-attachment 23514 as AttachmentRejectedError", async () => {
    const dbError = Object.assign(new Error("check violation"), {
      code: "23514",
      constraint: "tickets_some_non_attachment_check",
    });
    mocks.withUserTransaction.mockRejectedValue(dbError);

    const err = await createTicket(CLAIMS, ORG_ID, {
      subject: "Hello",
      description: "World",
      idempotencyKey: "f1300000-0000-4000-8000-000000000001",
      attachmentIds: ["f1400000-0000-4000-8000-000000000001"],
    }).then(
      () => null,
      (e: unknown) => e,
    );

    expect(err).toBe(dbError);
    expect(err).not.toBeInstanceOf(AttachmentRejectedError);
  });
});
