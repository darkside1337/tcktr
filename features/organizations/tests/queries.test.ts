import { describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  getVerifiedClaims: vi.fn(),
  withUserTransaction: vi.fn(),
}));

vi.mock("@/lib/auth/server", () => ({
  getVerifiedClaims: mocks.getVerifiedClaims,
}));

vi.mock("@/lib/db/with-user-transaction", () => ({
  withUserTransaction: mocks.withUserTransaction,
}));

import { listOrganizationsForUser } from "@/features/organizations/queries";

describe("listOrganizationsForUser", () => {
  it("returns nothing and reads no tenant data without a session", async () => {
    mocks.getVerifiedClaims.mockResolvedValue(null);

    await expect(listOrganizationsForUser()).resolves.toEqual([]);
    expect(mocks.withUserTransaction).not.toHaveBeenCalled();
  });
});
