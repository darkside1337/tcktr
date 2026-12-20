import { describe, expect, it } from "vitest";
import {
  ACCEPTANCE_CONFLICT_CODES,
  EMAIL_MAX_LENGTH,
  INVITATIONS_MESSAGE_KEYS,
  isAcceptanceConflictCode,
  isInvitationsValidationCode,
  resolveInvitationsMessage,
  type InvitationsErrorCode,
} from "@/features/invitations/messages";
import {
  createInvitationInputSchema,
  fieldErrorsFromIssues,
} from "@/features/invitations/schemas";
import { ACCEPTANCE_OUTCOMES } from "@/features/invitations/domain/invitation";
import { createTestTranslator } from "@/tests/support/i18n";

const t = createTestTranslator("en-GB");
const CODES = Object.keys(INVITATIONS_MESSAGE_KEYS) as InvitationsErrorCode[];

describe("invitation message map", () => {
  it("has one unique catalog key per code, all in the Invitations namespace", () => {
    expect(new Set(CODES).size).toBe(CODES.length);

    for (const code of CODES) {
      expect(INVITATIONS_MESSAGE_KEYS[code]).toMatch(/^Invitations\./);
    }
  });

  it.each(CODES)("resolves %s to non-empty English", (code) => {
    const text = resolveInvitationsMessage(t, code, {
      organizationName: "Northwind",
      minutes: 2,
    });

    expect(text.trim().length).toBeGreaterThan(0);
  });

  it("renders the ICU params for the length and rate-limit entries", () => {
    expect(resolveInvitationsMessage(t, "emailTooLong")).toBe(
      `Use ${EMAIL_MAX_LENGTH} characters or fewer.`,
    );
    expect(resolveInvitationsMessage(t, "rateLimit", { minutes: 1 })).toBe(
      "You've reached the invitation limit. Try again in 1 minute.",
    );
    expect(resolveInvitationsMessage(t, "rateLimit", { minutes: 2 })).toBe(
      "You've reached the invitation limit. Try again in 2 minutes.",
    );
  });

  it("keeps the five acceptance conflicts in the conflict vocabulary", () => {
    expect(ACCEPTANCE_CONFLICT_CODES).toHaveLength(5);

    for (const code of ACCEPTANCE_CONFLICT_CODES) {
      expect(isAcceptanceConflictCode(code)).toBe(true);
    }

    expect(isAcceptanceConflictCode("email_pending")).toBe(false);
    expect(isAcceptanceConflictCode("invitation_conflict")).toBe(false);
  });

  it("keeps the domain acceptance tokens aligned with the typed codes", () => {
    const domainTokens = Object.values(ACCEPTANCE_OUTCOMES).map(
      (outcome) => outcome.conflict,
    );

    expect([...domainTokens].sort()).toEqual(
      [...ACCEPTANCE_CONFLICT_CODES].sort(),
    );
  });
});

describe("invitation field mapping", () => {
  it("returns stable validation codes and no English text", () => {
    const parsed = createInvitationInputSchema.safeParse({
      email: "grace",
      role: "owner",
    });

    expect(parsed.success).toBe(false);
    if (!parsed.success) {
      const codes = fieldErrorsFromIssues(parsed.error.issues);

      expect(codes).toEqual({
        email: "emailInvalid",
        role: "roleInvalid",
      });
      for (const code of Object.values(codes)) {
        expect(isInvitationsValidationCode(code ?? "")).toBe(true);
      }
    }
  });
});
