import { describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  withUserTransaction: vi.fn(),
}));

vi.mock("@/lib/db/with-user-transaction", () => ({
  withUserTransaction: mocks.withUserTransaction,
}));

import { listOrganizationsForClaims } from "@/features/organizations/queries";

describe("listOrganizationsForClaims", () => {
  it("returns nothing and reads no tenant data without explicit claims", async () => {
    await expect(listOrganizationsForClaims(null)).resolves.toEqual([]);
    expect(mocks.withUserTransaction).not.toHaveBeenCalled();
  });
});
