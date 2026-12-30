import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  assertRealIdentityClaims: vi.fn(),
  withUserTransaction: vi.fn(),
  deleteStoredObject: vi.fn(),
}));

vi.mock("@/lib/auth/identity", () => ({
  assertRealIdentityClaims: mocks.assertRealIdentityClaims,
}));
vi.mock("@/lib/db/with-user-transaction", () => ({
  withUserTransaction: mocks.withUserTransaction,
}));
vi.mock("@/lib/storage", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/storage")>();
  return {
    ...actual,
    deleteStoredObject: mocks.deleteStoredObject,
  };
});

import { ForbiddenError } from "@/lib/observability/errors";
import { removeAttachmentUpload } from "@/features/attachments/mutations";

const CLAIMS = {
  sub: "a1000000-0000-4000-8000-000000000001",
  claims: {
    sub: "a1000000-0000-4000-8000-000000000001",
    role: "authenticated",
  },
};
const ORG_ID = "a1100000-0000-4000-8000-000000000001";
const ATTACHMENT_ID = "a1300000-0000-4000-8000-000000000001";

beforeEach(() => {
  vi.clearAllMocks();
});

describe("removeAttachmentUpload identity guard", () => {
  it("denies demo claims before opening a transaction or deleting storage", async () => {
    mocks.assertRealIdentityClaims.mockRejectedValue(new ForbiddenError());

    await expect(
      removeAttachmentUpload(CLAIMS, ORG_ID, ATTACHMENT_ID),
    ).rejects.toBeInstanceOf(ForbiddenError);

    expect(mocks.assertRealIdentityClaims).toHaveBeenCalledWith(CLAIMS);
    expect(mocks.withUserTransaction).not.toHaveBeenCalled();
    expect(mocks.deleteStoredObject).not.toHaveBeenCalled();
  });
});
