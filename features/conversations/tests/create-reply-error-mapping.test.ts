import { describe, expect, it, vi } from "vitest";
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

describe("createReply 23514 mapping", () => {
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
