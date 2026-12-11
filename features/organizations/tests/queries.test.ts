import { describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  getVerifiedClaims: vi.fn(),
}));

vi.mock("../../../lib/auth/server", () => ({
  getVerifiedClaims: mocks.getVerifiedClaims,
}));

import { listOrganizationsForUser } from "../queries";

describe("listOrganizationsForUser", () => {
  it("returns nothing and reads no tenant data without a session", async () => {
    mocks.getVerifiedClaims.mockResolvedValue(null);

    await expect(listOrganizationsForUser()).resolves.toEqual([]);
  });
});
