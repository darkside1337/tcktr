import { describe, expect, it } from "vitest";
import {
  acceptInvitationInputSchema,
  createInvitationInputSchema,
  EMAIL_MAX_LENGTH,
  fieldErrorsFromIssues,
  invitationEmailSchema,
  invitationIdSchema,
  invitationRoleSchema,
  invitationTokenSchema,
  organizationIdSchema,
  regenerateInvitationInputSchema,
  resolveFieldErrors,
  revokeInvitationInputSchema,
} from "@/features/invitations/schemas";
import { createTestTranslator } from "@/tests/support/i18n";

const ORGANIZATION_ID = "9a400000-0000-4000-8000-000000000001";
const INVITATION_ID = "9a500000-0000-4000-8000-000000000001";
const TOKEN = "a".repeat(43);

describe("invitationRoleSchema", () => {
  it("refuses owner as an invitation role", () => {
    const parsed = createInvitationInputSchema.safeParse({
      email: "grace.tan@northwind.co",
      role: "owner",
    });

    expect(parsed.success).toBe(false);
    if (!parsed.success) {
      expect(fieldErrorsFromIssues(parsed.error.issues).role).toBe(
        "roleInvalid",
      );
    }
  });

  it("accepts admin, agent and customer", () => {
    for (const role of ["admin", "agent", "customer"]) {
      expect(invitationRoleSchema.safeParse(role).success).toBe(true);
    }
  });
});

describe("invitationEmailSchema", () => {
  it("trims and lowercases the address", () => {
    const parsed = invitationEmailSchema.safeParse("  Grace.Tan@Northwind.CO ");

    expect(parsed.success).toBe(true);
    if (parsed.success) {
      expect(parsed.data).toBe("grace.tan@northwind.co");
    }
  });

  it("accepts 254 characters and refuses 255", () => {
    const atLimit = `${"a".repeat(241)}@example.test`;
    const overLimit = `${"a".repeat(242)}@example.test`;

    expect(atLimit).toHaveLength(254);
    expect(invitationEmailSchema.safeParse(atLimit).success).toBe(true);
    expect(invitationEmailSchema.safeParse(overLimit).success).toBe(false);
  });

  it("rejects an empty or malformed address", () => {
    for (const value of ["", "   ", "grace", "grace@", "@northwind.co"]) {
      expect(invitationEmailSchema.safeParse(value).success).toBe(false);
    }
  });
});

describe("invitationTokenSchema", () => {
  it("accepts exactly 43 base64url characters", () => {
    expect(invitationTokenSchema.safeParse(TOKEN).success).toBe(true);
    expect(
      invitationTokenSchema.safeParse("A-z_09".repeat(7) + "A").success,
    ).toBe(true);
  });

  it("rejects padding, other alphabets and the wrong length", () => {
    for (const value of [
      "a".repeat(42),
      "a".repeat(44),
      `${"a".repeat(42)}=`,
      `${"a".repeat(42)}+`,
      `${"a".repeat(42)}/`,
      "a".repeat(42) + "!",
      "",
    ]) {
      expect(invitationTokenSchema.safeParse(value).success).toBe(false);
    }
  });
});

describe("UUID targets", () => {
  it("accepts valid UUIDs and rejects malformed ones", () => {
    expect(organizationIdSchema.safeParse(ORGANIZATION_ID).success).toBe(true);
    expect(invitationIdSchema.safeParse(INVITATION_ID).success).toBe(true);

    for (const value of ["", "not-a-uuid", "9a400000-0000-4000-8000"]) {
      expect(organizationIdSchema.safeParse(value).success).toBe(false);
      expect(invitationIdSchema.safeParse(value).success).toBe(false);
    }
  });

  it("validates both ids in the regenerate input", () => {
    expect(
      regenerateInvitationInputSchema.safeParse({
        organizationId: ORGANIZATION_ID,
        invitationId: "not-a-uuid",
      }).success,
    ).toBe(false);

    expect(
      regenerateInvitationInputSchema.safeParse({
        organizationId: ORGANIZATION_ID,
        invitationId: INVITATION_ID,
      }).success,
    ).toBe(true);
  });
});

describe("revokeInvitationInputSchema", () => {
  it("validates both ids in the revoke input", () => {
    expect(
      revokeInvitationInputSchema.safeParse({
        organizationId: ORGANIZATION_ID,
        invitationId: "not-a-uuid",
      }).success,
    ).toBe(false);
    expect(
      revokeInvitationInputSchema.safeParse({
        organizationId: ORGANIZATION_ID,
        invitationId: INVITATION_ID,
      }).success,
    ).toBe(true);
  });
});

describe("acceptInvitationInputSchema", () => {
  it("requires the token shape and rejects a longer value", () => {
    expect(
      acceptInvitationInputSchema.safeParse({ token: TOKEN }).success,
    ).toBe(true);
    expect(
      acceptInvitationInputSchema.safeParse({ token: `${TOKEN}x` }).success,
    ).toBe(false);
    expect(acceptInvitationInputSchema.safeParse({}).success).toBe(false);
  });
});

describe("fieldErrorsFromIssues", () => {
  it("keeps the first stable code per known field and ignores other paths", () => {
    const errors = fieldErrorsFromIssues([
      { path: ["email"], message: "emailInvalid" },
      { path: ["role"], message: "roleInvalid" },
      { path: ["email"], message: "emailTooLong" },
      { path: ["organizationId"], message: "organizationIdInvalid" },
    ]);

    expect(errors).toEqual({ email: "emailInvalid", role: "roleInvalid" });
  });

  it("ignores English text so no message can leak through", () => {
    const errors = fieldErrorsFromIssues([
      {
        path: ["email"],
        message: "Enter an email address in the form name@example.com.",
      },
      { path: ["role"], message: "Invalid option" },
    ]);

    expect(errors).toEqual({});
  });

  it("maps an invalid email and role to their fields", () => {
    const parsed = createInvitationInputSchema.safeParse({
      email: "grace",
      role: "owner",
    });

    expect(parsed.success).toBe(false);
    if (!parsed.success) {
      expect(fieldErrorsFromIssues(parsed.error.issues)).toEqual({
        email: "emailInvalid",
        role: "roleInvalid",
      });
    }
  });

  it("maps an over-long email to its length code", () => {
    const parsed = createInvitationInputSchema.safeParse({
      email: `${"a".repeat(242)}@example.test`,
      role: "customer",
    });

    expect(parsed.success).toBe(false);
    if (!parsed.success) {
      expect(fieldErrorsFromIssues(parsed.error.issues)).toEqual({
        email: "emailTooLong",
      });
    }
  });
});

describe("resolveFieldErrors", () => {
  const t = createTestTranslator("en-GB");

  it("renders the exact English for stable field codes", () => {
    expect(
      resolveFieldErrors(t, { email: "emailInvalid", role: "roleInvalid" }),
    ).toEqual({
      email: "Enter an email address in the form name@example.com.",
      role: "Choose admin, agent or customer.",
    });
  });

  it("renders the length limit from the schema constant", () => {
    expect(resolveFieldErrors(t, { email: "emailTooLong" })).toEqual({
      email: `Use ${EMAIL_MAX_LENGTH} characters or fewer.`,
    });
  });

  it("returns no fields for an empty code map", () => {
    expect(resolveFieldErrors(t, {})).toEqual({});
  });
});

describe("stable schema codes", () => {
  it("carries codes instead of English in the issue message slot", () => {
    expect(
      invitationTokenSchema.safeParse("bad").error?.issues[0]?.message,
    ).toBe("tokenInvalid");
    expect(invitationIdSchema.safeParse("bad").error?.issues[0]?.message).toBe(
      "invitationIdInvalid",
    );
    expect(
      invitationEmailSchema.safeParse("bad").error?.issues[0]?.message,
    ).toBe("emailInvalid");
  });

  it("leaves the organisations-owned id parser successful on valid input", () => {
    expect(organizationIdSchema.safeParse(ORGANIZATION_ID).success).toBe(true);
  });
});
