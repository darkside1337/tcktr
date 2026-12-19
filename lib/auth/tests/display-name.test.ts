import { describe, expect, it } from "vitest";
import {
  displayNameForUser,
  type ProfileUser,
} from "@/lib/auth/ensure-profile";

function user(overrides: Partial<ProfileUser>): ProfileUser {
  return {
    id: "90000000-0000-4000-8000-000000000010",
    email: undefined,
    user_metadata: {},
    ...overrides,
  };
}

describe("displayNameForUser", () => {
  it("prefers a non-blank verified full name", () => {
    expect(
      displayNameForUser(
        user({
          email: "ada@example.test",
          user_metadata: { full_name: "  Ada Lovelace  " },
        }),
      ),
    ).toBe("Ada Lovelace");
  });

  it("falls back to the email local part", () => {
    expect(
      displayNameForUser(
        user({
          email: "grace.hopper@example.test",
          user_metadata: { full_name: "   " },
        }),
      ),
    ).toBe("grace.hopper");
  });

  it("falls back to User when neither is present", () => {
    expect(displayNameForUser(user({}))).toBe("User");
  });

  it("falls back to User when user metadata is null", () => {
    expect(
      displayNameForUser(
        user({
          user_metadata: null as unknown as ProfileUser["user_metadata"],
        }),
      ),
    ).toBe("User");
  });
});
