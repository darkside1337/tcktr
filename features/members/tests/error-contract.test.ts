import { describe, expect, it } from "vitest";
import { createTestTranslator } from "@/tests/support/i18n";
import {
  MEMBERS_MESSAGE_KEYS,
  memberErrorCode,
  memberMessage,
  type MemberErrorCode,
} from "@/features/members/messages";
import { errorCodeOrFallback } from "@/lib/i18n/error-message";
import { ConflictError, ValidationError } from "@/lib/observability/errors";

const t = createTestTranslator("en-GB");
const CODES = Object.keys(MEMBERS_MESSAGE_KEYS) as MemberErrorCode[];

describe("members error contract", () => {
  it("resolves every mapped code to non-empty English", () => {
    expect(CODES.length).toBeGreaterThan(0);
    for (const code of CODES) {
      const message = memberMessage(t, code);
      expect(message, code).toBeTruthy();
      expect(message, code).not.toBe(code);
    }
  });

  it("pins the English for the action-facing and domain codes", () => {
    expect(memberMessage(t, "unauthenticated")).toBe(
      "Your session has expired. Sign in again and try again.",
    );
    expect(memberMessage(t, "forbidden")).toBe(
      "Only owners and admins can manage members.",
    );
    expect(memberMessage(t, "not-found")).toBe(
      "That member could not be found. Reload the page and try again.",
    );
    expect(memberMessage(t, "conflict")).toBe(
      "A teammate updated this member after you loaded the page. Review the latest before changing access.",
    );
    expect(memberMessage(t, "unknown")).toBe(
      "The member could not be updated. Nothing was changed. Try again.",
    );
    expect(memberMessage(t, "invalid_selection")).toBe(
      "Check the selected member and try again.",
    );
    expect(memberMessage(t, "invalid_member_change")).toBe(
      "Invalid member change",
    );
    expect(memberMessage(t, "role_change_not_allowed")).toBe(
      "Only active admins and agents can have their role changed.",
    );
    expect(memberMessage(t, "status_change_not_allowed")).toBe(
      "That status change is not allowed for this member.",
    );
    expect(memberMessage(t, "member_changed")).toBe(
      memberMessage(t, "conflict"),
    );
  });

  it("resolves coded domain errors without reading their English message", () => {
    const roleError = new ValidationError({
      code: memberErrorCode("role_change_not_allowed"),
    });
    expect(
      errorCodeOrFallback(roleError, MEMBERS_MESSAGE_KEYS, "validation"),
    ).toBe("role_change_not_allowed");

    const statusError = new ValidationError({
      code: memberErrorCode("status_change_not_allowed"),
    });
    expect(
      errorCodeOrFallback(statusError, MEMBERS_MESSAGE_KEYS, "validation"),
    ).toBe("status_change_not_allowed");

    const conflict = new ConflictError({
      code: memberErrorCode("member_changed"),
    });
    expect(
      errorCodeOrFallback(conflict, MEMBERS_MESSAGE_KEYS, "conflict"),
    ).toBe("member_changed");

    // Legacy string constructors keep the class default code; their message is
    // never used as a code.
    const legacy = new ValidationError("role_change_not_allowed");
    expect(
      errorCodeOrFallback(legacy, MEMBERS_MESSAGE_KEYS, "validation"),
    ).toBe("validation");
  });
});
