import { z } from "zod";
import { INVITATION_ROLES } from "./domain/invitation";

export type { InvitationRole } from "./domain/invitation";
import { organizationIdSchema } from "@/features/organizations/schemas";
import type { MessageTranslator } from "@/lib/i18n/error-message";
import {
  EMAIL_MAX_LENGTH,
  isInvitationsValidationCode,
  issueCodeFromMessage,
  resolveInvitationsMessage,
  validationCode,
  type InvitationsErrorCode,
} from "./messages";

// Browser-safe: no server-only, database or Node imports. The P-14 form, the
// P-06 acceptance action and the Server Actions share these schemas. The
// organisation UUID parser is owned by features/organizations; it is imported
// rather than copied so both features agree on the message and shape.
export { organizationIdSchema };
export { EMAIL_MAX_LENGTH };

export const invitationEmailSchema = z
  .string()
  .trim()
  .toLowerCase()
  .email(validationCode("emailInvalid"))
  .max(EMAIL_MAX_LENGTH, validationCode("emailTooLong"));

// Owner is deliberately absent: an invitation can never grant ownership, and
// exactly one active owner is enforced separately (ORG-03).
export const invitationRoleSchema = z.enum(INVITATION_ROLES, {
  error: validationCode("roleInvalid"),
});

// 32 random bytes encode to 43 unpadded base64url characters.
export const invitationTokenSchema = z
  .string()
  .regex(/^[A-Za-z0-9_-]{43}$/, validationCode("tokenInvalid"));

export const invitationIdSchema = z.uuid(validationCode("invitationIdInvalid"));

export const createInvitationInputSchema = z.object({
  email: invitationEmailSchema,
  role: invitationRoleSchema,
});

export type CreateInvitationInput = z.infer<typeof createInvitationInputSchema>;

export const regenerateInvitationInputSchema = z.object({
  organizationId: organizationIdSchema,
  invitationId: invitationIdSchema,
});

export type RegenerateInvitationInput = z.infer<
  typeof regenerateInvitationInputSchema
>;

export const revokeInvitationInputSchema = z.object({
  organizationId: organizationIdSchema,
  invitationId: invitationIdSchema,
});

export type RevokeInvitationInput = {
  organizationId: string;
  invitationId: string;
};

export const acceptInvitationInputSchema = z.object({
  token: invitationTokenSchema,
});

export type AcceptInvitationInput = z.infer<typeof acceptInvitationInputSchema>;

// English strings returned in action state (the UI contract stays unchanged).
export type InvitationFieldErrors = { email?: string; role?: string };

// Stable codes derived from Zod issues, safe to store or compare.
export type InvitationFieldErrorCodes = {
  email?: InvitationsErrorCode;
  role?: InvitationsErrorCode;
};

// First validation code per known field wins; other paths and unrecognised
// messages are ignored so no English text can leak through.
export function fieldErrorsFromIssues(
  issues: {
    path: PropertyKey[];
    message: string;
  }[],
): InvitationFieldErrorCodes {
  const errors: InvitationFieldErrorCodes = {};

  for (const issue of issues) {
    const field = issue.path[0];
    if (!isInvitationsValidationCode(issue.message)) {
      continue;
    }
    if (field === "email" && !errors.email) {
      errors.email = issue.message;
    }
    if (field === "role" && !errors.role) {
      errors.role = issue.message;
    }
  }

  return errors;
}

export function resolveFieldErrors(
  t: MessageTranslator,
  codes: InvitationFieldErrorCodes,
): InvitationFieldErrors {
  return {
    ...(codes.email
      ? { email: resolveInvitationsMessage(t, codes.email) }
      : {}),
    ...(codes.role ? { role: resolveInvitationsMessage(t, codes.role) } : {}),
  };
}

// Mutation-side helper: the first issue's code, or the generic fallback.
export function validationErrorCode(
  issues: {
    message: string;
  }[],
): InvitationsErrorCode {
  const issue = issues[0];
  return issue ? issueCodeFromMessage(issue) : "invalidInvitation";
}
