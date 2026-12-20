import { describe, expect, it } from "vitest";
import { AccountDeletionIncompleteError } from "@/features/account/domain";
import {
  ACCOUNT_MESSAGE_KEYS,
  resolveAccountMessage,
  type AccountErrorCode,
} from "@/features/account/messages";
import { ValidationError } from "@/lib/observability/errors";
import { createTestTranslator } from "@/tests/support/i18n";

const CODES = Object.keys(ACCOUNT_MESSAGE_KEYS) as AccountErrorCode[];

describe("account error contract", () => {
  const t = createTestTranslator("en-GB");

  it("resolves every mapped code to non-empty English", () => {
    expect(CODES.length).toBeGreaterThan(0);
    for (const code of CODES) {
      const params =
        code === "display_name_too_long" ? { max: 100 } : undefined;
      const message = resolveAccountMessage(t, code, params);
      expect(message.length, code).toBeGreaterThan(0);
      expect(message, code).not.toContain("{");
    }
  });

  it("carries typed codes on every user-facing account error", () => {
    const avatar = [
      ["avatar_too_large", "Avatar must be 2 MB or smaller."],
      ["avatar_invalid_type", "Choose a PNG, JPEG or WebP image."],
      [
        "avatar_signature_mismatch",
        "This file's contents do not match its type.",
      ],
    ] as const;

    for (const [code, english] of avatar) {
      const error = new ValidationError({ code });
      expect(error.code).toBe(code);
      expect(error.params).toEqual({});
      expect(resolveAccountMessage(t, error.code as AccountErrorCode)).toBe(
        english,
      );
    }

    const displayName = new ValidationError({ code: "display_name_required" });
    expect(displayName.code).toBe("display_name_required");
    expect(resolveAccountMessage(t, displayName.code as AccountErrorCode)).toBe(
      "Enter a display name",
    );

    const mismatch = new ValidationError({ code: "confirmation_mismatch" });
    expect(mismatch.code).toBe("confirmation_mismatch");
    expect(resolveAccountMessage(t, mismatch.code as AccountErrorCode)).toBe(
      "The address must match exactly. Delete account stays held until it does.",
    );

    const incomplete = new AccountDeletionIncompleteError();
    expect(incomplete.code).toBe("deletion_incomplete");
    expect(incomplete.params).toEqual({});
    expect(resolveAccountMessage(t, incomplete.code as AccountErrorCode)).toBe(
      "Your profile and memberships were deleted, but your sign-in still exists. Try again to finish deleting the account.",
    );
  });

  it("keeps legacy English diagnostics out of the code map", () => {
    const plain = new ValidationError("Avatar must be 2 MB or smaller.");
    expect(plain.code).toBe("validation");
    expect(Object.hasOwn(ACCOUNT_MESSAGE_KEYS, plain.code)).toBe(false);
  });
});
