import { describe, expect, it } from "vitest";
import {
  deleteAccountFieldErrorCodes,
  profileFieldErrorCodes,
  resolveAccountMessage,
} from "@/features/account/messages";
import {
  AVATAR_MAX_BYTES,
  AVATAR_MIME_TYPES,
  DISPLAY_NAME_MAX_LENGTH,
  deleteAccountInputSchema,
  updateProfileInputSchema,
} from "@/features/account/schemas";
import { createTestTranslator } from "@/tests/support/i18n";

describe("account schema constants", () => {
  it("pins the display-name, avatar size and MIME limits", () => {
    expect(DISPLAY_NAME_MAX_LENGTH).toBe(100);
    expect(AVATAR_MAX_BYTES).toBe(2 * 1024 * 1024);
    expect(AVATAR_MIME_TYPES).toEqual([
      "image/png",
      "image/jpeg",
      "image/webp",
    ]);
  });
});

describe("updateProfileInputSchema", () => {
  it("trims a valid display name", () => {
    const parsed = updateProfileInputSchema.safeParse({
      displayName: "  Tom Okafor  ",
    });

    expect(parsed.success).toBe(true);
    if (parsed.success) {
      expect(parsed.data).toEqual({ displayName: "Tom Okafor" });
    }
  });

  it("rejects blank and whitespace-only names with the stable code", () => {
    for (const displayName of ["", "   "]) {
      const parsed = updateProfileInputSchema.safeParse({ displayName });
      expect(parsed.success).toBe(false);
      if (!parsed.success) {
        expect(parsed.error.issues[0]?.message).toBe("display_name_required");
      }
    }
  });

  it("accepts 100 characters and rejects 101 with the stable code", () => {
    expect(
      updateProfileInputSchema.safeParse({
        displayName: "a".repeat(DISPLAY_NAME_MAX_LENGTH),
      }).success,
    ).toBe(true);

    const parsed = updateProfileInputSchema.safeParse({
      displayName: "a".repeat(DISPLAY_NAME_MAX_LENGTH + 1),
    });
    expect(parsed.success).toBe(false);
    if (!parsed.success) {
      expect(parsed.error.issues[0]?.message).toBe("display_name_too_long");
    }
  });
});

describe("deleteAccountInputSchema", () => {
  it("requires a non-empty confirmation of at most 320 characters", () => {
    expect(
      deleteAccountInputSchema.safeParse({
        confirmation: "tom.okafor@northwind.co",
      }).success,
    ).toBe(true);

    const empty = deleteAccountInputSchema.safeParse({ confirmation: "" });
    expect(empty.success).toBe(false);
    if (!empty.success) {
      expect(empty.error.issues[0]?.message).toBe("confirmation_required");
    }

    expect(
      deleteAccountInputSchema.safeParse({ confirmation: "a".repeat(320) })
        .success,
    ).toBe(true);
    const tooLong = deleteAccountInputSchema.safeParse({
      confirmation: "a".repeat(321),
    });
    expect(tooLong.success).toBe(false);
    if (!tooLong.success) {
      expect(tooLong.error.issues[0]?.message).toBe("confirmation_too_long");
    }
  });
});

describe("account field-error code mapping", () => {
  it("maps display-name issues to codes, never message text", () => {
    expect(
      profileFieldErrorCodes([
        { path: ["displayName"], message: "display_name_too_long" },
      ]),
    ).toEqual({ displayName: "display_name_too_long" });
    expect(
      profileFieldErrorCodes([
        { path: ["displayName"], message: "some zod default text" },
      ]),
    ).toEqual({ displayName: "display_name_required" });
    expect(profileFieldErrorCodes([])).toEqual({
      displayName: "display_name_required",
    });
  });

  it("maps confirmation issues to codes, never message text", () => {
    expect(
      deleteAccountFieldErrorCodes([
        { path: ["confirmation"], message: "confirmation_too_long" },
      ]),
    ).toEqual({ confirmation: "confirmation_too_long" });
    expect(
      deleteAccountFieldErrorCodes([
        { path: ["confirmation"], message: "some zod default text" },
      ]),
    ).toEqual({ confirmation: "confirmation_required" });
    expect(deleteAccountFieldErrorCodes([])).toEqual({
      confirmation: "confirmation_required",
    });
  });
});

describe("account message resolver", () => {
  const t = createTestTranslator("en-GB");

  it("renders the exact existing English for validation codes", () => {
    expect(resolveAccountMessage(t, "display_name_required")).toBe(
      "Enter a display name",
    );
    expect(resolveAccountMessage(t, "display_name_invalid")).toBe(
      "Enter a display name",
    );
    expect(
      resolveAccountMessage(t, "display_name_too_long", {
        max: DISPLAY_NAME_MAX_LENGTH,
      }),
    ).toBe("Keep the display name to 100 characters or fewer.");
    expect(resolveAccountMessage(t, "confirmation_required")).toBe(
      "Type your email address to confirm.",
    );
    expect(resolveAccountMessage(t, "confirmation_too_long")).toBe(
      "Too big: expected string to have <=320 characters",
    );
  });

  it("renders the exact existing English for action outcome codes", () => {
    expect(resolveAccountMessage(t, "delete_mismatch")).toBe(
      "The address must match exactly. Delete account stays held until it does.",
    );
    expect(resolveAccountMessage(t, "confirmation_mismatch")).toBe(
      "The address must match exactly. Delete account stays held until it does.",
    );
    expect(resolveAccountMessage(t, "delete_incomplete")).toBe(
      "Your profile and memberships were deleted, but your sign-in still exists. Try again to finish deleting the account.",
    );
    expect(resolveAccountMessage(t, "delete_owner_block")).toBe(
      "Ownership cannot be transferred in this version, so this account cannot be deleted.",
    );
  });
});
