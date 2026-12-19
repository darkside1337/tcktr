import { describe, expect, it } from "vitest";
import {
  AVATAR_MAX_BYTES,
  AVATAR_MIME_TYPES,
  DISPLAY_NAME_MAX_LENGTH,
  deleteAccountInputSchema,
  updateProfileInputSchema,
} from "@/features/account/schemas";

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

  it("rejects blank and whitespace-only names with the locked message", () => {
    for (const displayName of ["", "   "]) {
      const parsed = updateProfileInputSchema.safeParse({ displayName });
      expect(parsed.success).toBe(false);
      if (!parsed.success) {
        expect(parsed.error.issues[0]?.message).toBe("Enter a display name");
      }
    }
  });

  it("accepts 100 characters and rejects 101 with the locked message", () => {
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
      expect(parsed.error.issues[0]?.message).toBe(
        "Keep the display name to 100 characters or fewer.",
      );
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
      expect(empty.error.issues[0]?.message).toBe(
        "Type your email address to confirm.",
      );
    }

    expect(
      deleteAccountInputSchema.safeParse({ confirmation: "a".repeat(320) })
        .success,
    ).toBe(true);
    expect(
      deleteAccountInputSchema.safeParse({ confirmation: "a".repeat(321) })
        .success,
    ).toBe(false);
  });
});
