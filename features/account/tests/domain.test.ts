import { describe, expect, it } from "vitest";
import {
  ACCOUNT_DELETED_LOGIN_REASON,
  DELETED_DISPLAY_NAME,
  matchesDeletionConfirmation,
} from "@/features/account/domain";

describe("account constants", () => {
  it("owns the anonymised display name and login reason", () => {
    expect(DELETED_DISPLAY_NAME).toBe("Deleted User");
    expect(ACCOUNT_DELETED_LOGIN_REASON).toBe("account-deleted");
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
