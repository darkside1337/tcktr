import { describe, expect, it, vi } from "vitest";
import {
  AttachmentRejectedError,
  QuotaExceededError,
} from "@/lib/observability/errors";
import type { DbTransaction } from "@/lib/db/with-user-transaction";

const mocks = vi.hoisted(() => ({
  withUserTransaction: vi.fn(),
}));

vi.mock("@/lib/db/with-user-transaction", () => ({
  withUserTransaction: mocks.withUserTransaction,
}));
vi.mock("@/lib/auth/identity", () => ({
  assertRealIdentityClaims: vi.fn().mockResolvedValue(undefined),
}));

import {
  bindAttachmentsInTransaction,
  createAttachmentUpload,
} from "@/features/attachments/mutations";

const CLAIMS = {
  sub: "a1000000-0000-4000-8000-000000000001",
  claims: { sub: "a1000000-0000-4000-8000-000000000001" },
};
const ORG_ID = "a1100000-0000-4000-8000-000000000001";
const MESSAGE_ID = "a1200000-0000-4000-8000-000000000001";
const ATTACHMENT_ID = "a1300000-0000-4000-8000-000000000001";

function transactionRejecting(error: unknown): DbTransaction {
  return {
    execute: vi.fn().mockRejectedValue(error),
  } as unknown as DbTransaction;
}

async function caught(promise: Promise<unknown>): Promise<unknown> {
  return promise.then(
    () => null,
    (error: unknown) => error,
  );
}

async function bindFailure(error: unknown): Promise<unknown> {
  return caught(
    bindAttachmentsInTransaction(transactionRejecting(error), {
      organizationId: ORG_ID,
      messageId: MESSAGE_ID,
      attachmentIds: [ATTACHMENT_ID],
    }),
  );
}

describe("attachment error mapping", () => {
  it.each([
    ["message_attachments_count_limit", "too-many"],
    ["message_attachments_total_size_limit", "total-size"],
  ] as const)("maps 23514 constraint %s to %s", async (constraint, reason) => {
    const error = await bindFailure(
      Object.assign(new Error("check violation"), {
        code: "23514",
        constraint,
      }),
    );

    expect(error).toBeInstanceOf(AttachmentRejectedError);
    expect((error as AttachmentRejectedError).reason).toBe(reason);
  });

  it("uses the first message on the chain, not the code record's message", async () => {
    const dbError = Object.assign(new Error("outer wrapper message"), {
      cause: {
        code: "23514",
        message: "message_attachments_count_limit count limit",
      },
    });

    const error = await bindFailure(dbError);

    expect(error).toBeInstanceOf(AttachmentRejectedError);
    expect((error as AttachmentRejectedError).reason).toBe("signature");
  });

  it("maps non-constraint 23514 messages from a plain-object cause", async () => {
    const dbError = Object.assign(new Error("outer wrapper message"), {
      cause: {
        code: "23514",
        message: "message_attachments_total_size_limit total size",
      },
    });

    const error = await bindFailure(dbError);

    expect(error).toBeInstanceOf(AttachmentRejectedError);
    expect((error as AttachmentRejectedError).reason).toBe("signature");
  });

  it("uses the message marker when the constraint is absent", async () => {
    const dbError = Object.assign(new Error("check violation"), {
      code: "23514",
      message: "unrelated total size marker",
    });

    const error = await bindFailure(dbError);

    expect(error).toBeInstanceOf(AttachmentRejectedError);
    expect((error as AttachmentRejectedError).reason).toBe("total-size");
  });

  it("rethrows errors when no object cause exists", async () => {
    const dbError = Object.assign(new Error("network down"), {
      cause: "not-an-object",
    });

    const error = await bindFailure(dbError);

    expect(error).toBe(dbError);
  });

  it("maps 53000 on upload intent to QuotaExceededError", async () => {
    const dbError = Object.assign(new Error("disk full"), {
      cause: { code: "53000", message: "insufficient resources" },
    });
    mocks.withUserTransaction.mockRejectedValue(dbError);

    const error = await caught(
      createAttachmentUpload(CLAIMS, ORG_ID, {
        originalFilename: "note.txt",
        contentType: "text/plain",
        sizeBytes: 10,
        existingAttachmentIds: [],
      }),
    );

    expect(error).toBeInstanceOf(QuotaExceededError);
  });
});
