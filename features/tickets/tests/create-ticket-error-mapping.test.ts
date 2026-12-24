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
  TICKET_CREATE_RATE_LIMIT: {},
}));

import { createTicket } from "@/features/tickets/mutations";

const CLAIMS = {
  sub: "f1000000-0000-4000-8000-000000000001",
  claims: { sub: "f1000000-0000-4000-8000-000000000001" },
};
const ORG_ID = "f1100000-0000-4000-8000-000000000001";

describe("createTicket 23514 mapping", () => {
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
