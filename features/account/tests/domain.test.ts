import { describe, expect, it } from "vitest";
import {
  ACCOUNT_DELETED_LOGIN_REASON,
  DELETED_DISPLAY_NAME,
  accountDeletionBlock,
  matchesDeletionConfirmation,
} from "../domain";

describe("account constants", () => {
  it("owns the anonymised display name and login reason", () => {
    expect(DELETED_DISPLAY_NAME).toBe("Deleted User");
    expect(ACCOUNT_DELETED_LOGIN_REASON).toBe("account-deleted");
  });
});

describe("accountDeletionBlock", () => {
  it("does not block when there is no active-owned organisation", () => {
    expect(accountDeletionBlock([])).toEqual({ blocked: false });
  });

  it("blocks and preserves the sorted organisation names", () => {
    expect(accountDeletionBlock(["Acme Support", "Zulu Tickets"])).toEqual({
      blocked: true,
      organizationNames: ["Acme Support", "Zulu Tickets"],
    });
    expect(accountDeletionBlock(["Only Org"])).toEqual({
      blocked: true,
      organizationNames: ["Only Org"],
    });
  });

  it("returns a copy rather than aliasing the caller's array", () => {
    const names = ["Acme Support"];
    const result = accountDeletionBlock(names);
    names.push("Later Org");

    expect(result).toEqual({
      blocked: true,
      organizationNames: ["Acme Support"],
    });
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
