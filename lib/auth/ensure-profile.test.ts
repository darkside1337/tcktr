import { beforeEach, describe, expect, it, vi } from "vitest";
import { ProfileDeletedError } from "@/lib/observability/errors";

const mocks = vi.hoisted(() => ({
  withUserTransaction: vi.fn(),
}));

vi.mock("@/lib/db/with-user-transaction", () => ({
  withUserTransaction: mocks.withUserTransaction,
}));

import { ensureProfile } from "@/lib/auth/ensure-profile";

function makeUser(id: string) {
  return {
    id,
    email: "person@example.test",
    user_metadata: { full_name: "Person" },
  };
}

beforeEach(() => {
  vi.clearAllMocks();
});

describe("ensureProfile", () => {
  it("maps a 42501 profile_deleted error to ProfileDeletedError", async () => {
    const error = Object.assign(new Error("profile_deleted"), {
      code: "42501",
    });
    mocks.withUserTransaction.mockRejectedValue(error);

    await expect(
      ensureProfile(makeUser("u-profile-deleted")),
    ).rejects.toBeInstanceOf(ProfileDeletedError);
  });

  it("rethrows 42501 errors that are not a profile_deleted rejection", async () => {
    const error = Object.assign(
      new Error("permission denied for table profiles"),
      { code: "42501" },
    );
    mocks.withUserTransaction.mockRejectedValue(error);

    await expect(ensureProfile(makeUser("u-42501-other"))).rejects.toBe(error);
  });
});
