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
  MESSAGE_CREATE_RATE_LIMIT: {},
}));

import { createReply } from "@/features/conversations/mutations";

const CLAIMS = {
  sub: "a1000000-0000-4000-8000-000000000001",
  claims: { sub: "a1000000-0000-4000-8000-000000000001" },
};
const ORG_ID = "a1100000-0000-4000-8000-000000000001";
const TICKET_ID = "a1200000-0000-4000-8000-000000000001";

beforeEach(() => {
  vi.clearAllMocks();
});

const REPLY = {
  body: "Hello",
  visibility: "public" as const,
  idempotencyKey: "a1400000-0000-4000-8000-000000000001",
  version: 1,
};

describe("createReply error mapping", () => {
  it("replays on the idempotency index 23505 from a plain-object cause", async () => {
    const dbError = Object.assign(new Error("insert failed"), {
      cause: {
        code: "23505",
        constraint: "messages_idempotency_idx",
        message: "duplicate key",
      },
    });
    const execute = vi.fn().mockResolvedValue([]);
    mocks.withUserTransaction
      .mockRejectedValueOnce(dbError)
      .mockImplementationOnce(
        async (
          _claims: unknown,
          fn: (tx: { execute: typeof execute }) => unknown,
        ) => fn({ execute }),
      );

    const error = await createReply(CLAIMS, ORG_ID, TICKET_ID, REPLY).then(
      () => null,
      (e: unknown) => e,
    );

    expect(error).toBe(dbError);
    expect(mocks.withUserTransaction).toHaveBeenCalledTimes(2);
    expect(execute).toHaveBeenCalledTimes(1);
  });

  it("does not replay on a different 23505 constraint", async () => {
    const dbError = Object.assign(new Error("insert failed"), {
      cause: {
        code: "23505",
        constraint: "messages_other_idx",
        message: "duplicate key",
      },
    });
    mocks.withUserTransaction.mockRejectedValue(dbError);

    const error = await createReply(CLAIMS, ORG_ID, TICKET_ID, REPLY).then(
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

    const error = await createReply(CLAIMS, ORG_ID, TICKET_ID, REPLY).then(
      () => null,
      (e: unknown) => e,
    );

    expect(error).toBe(dbError);
  });

  it("does not remap a non-attachment 23514 as AttachmentRejectedError", async () => {
    const dbError = Object.assign(new Error("check violation"), {
      code: "23514",
      constraint: "messages_some_non_attachment_check",
    });
    mocks.withUserTransaction.mockRejectedValue(dbError);

    const err = await createReply(CLAIMS, ORG_ID, TICKET_ID, {
      body: "Hello",
      visibility: "public",
      idempotencyKey: "a1400000-0000-4000-8000-000000000001",
      version: 1,
      attachmentIds: ["a1500000-0000-4000-8000-000000000001"],
    }).then(
      () => null,
      (e: unknown) => e,
    );

    expect(err).toBe(dbError);
    expect(err).not.toBeInstanceOf(AttachmentRejectedError);
  });
});
