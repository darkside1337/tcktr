import { describe, expect, it } from "vitest";
import {
  ACCOUNT_DELETED_LOGIN_REASON,
  AccountDeletionIncompleteError,
  DELETED_DISPLAY_NAME,
  matchesDeletionConfirmation,
  versionedAvatarUrl,
} from "@/features/account/domain";

describe("account constants", () => {
  it("owns the anonymised display name and login reason", () => {
    expect(DELETED_DISPLAY_NAME).toBe("Deleted User");
    expect(ACCOUNT_DELETED_LOGIN_REASON).toBe("account-deleted");
  });
});

describe("AccountDeletionIncompleteError", () => {
  it("carries a stable code and params while keeping the English diagnostic", () => {
    const error = new AccountDeletionIncompleteError();
    expect(error).toBeInstanceOf(Error);
    expect(error.name).toBe("AccountDeletionIncompleteError");
    expect(error.code).toBe("deletion_incomplete");
    expect(error.params).toEqual({});
    expect(error.message).toBe(
      "The profile was deleted, but the sign-in could not be removed.",
    );
  });

  it("accepts an explicit code and params", () => {
    const error = new AccountDeletionIncompleteError({
      code: "deletion_incomplete",
      params: { attempt: 2 },
    });
    expect(error.code).toBe("deletion_incomplete");
    expect(error.params).toEqual({ attempt: 2 });
  });
});

describe("versionedAvatarUrl", () => {
  it("versions the avatar URL with the encoded stored path", () => {
    expect(versionedAvatarUrl("user-1", "user-1/avatar-a.png")).toBe(
      "/api/avatars/user-1?v=user-1%2Favatar-a.png",
    );
    expect(versionedAvatarUrl("user-1", "user-1/avatar-b.png")).not.toBe(
      versionedAvatarUrl("user-1", "user-1/avatar-a.png"),
    );
  });
});

describe("matchesDeletionConfirmation", () => {
  it("requires an exact case-sensitive match with no trimming", () => {
    expect(
      matchesDeletionConfirmation(
        "tom.okafor@northwind.co",
        "tom.okafor@northwind.co",
      ),
    ).toBe(true);
    expect(
      matchesDeletionConfirmation(
        "Tom.Okafor@northwind.co",
        "tom.okafor@northwind.co",
      ),
    ).toBe(false);
    expect(
      matchesDeletionConfirmation(
        " tom.okafor@northwind.co ",
        "tom.okafor@northwind.co",
      ),
    ).toBe(false);
    expect(
      matchesDeletionConfirmation(
        "tom.okafor@northwind.co ",
        "tom.okafor@northwind.co",
      ),
    ).toBe(false);
  });

  it("rejects mismatches and an empty email", () => {
    expect(matchesDeletionConfirmation("", "tom.okafor@northwind.co")).toBe(
      false,
    );
    expect(
      matchesDeletionConfirmation(
        "someone@else.test",
        "tom.okafor@northwind.co",
      ),
    ).toBe(false);
    expect(matchesDeletionConfirmation("", "")).toBe(false);
  });
});
