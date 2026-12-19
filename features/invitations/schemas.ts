import { z } from "zod";
import { INVITATION_ROLES } from "./domain/invitation";

export type { InvitationRole } from "./domain/invitation";
import { organizationIdSchema } from "@/features/organizations/schemas";

// Browser-safe: no server-only, database or Node imports. The P-14 form, the
// P-06 acceptance action and the Server Actions share these schemas. The
// organisation UUID parser is owned by features/organizations; it is imported
// rather than copied so both features agree on the message and shape.
export { organizationIdSchema };

export const EMAIL_MAX_LENGTH = 254;

export const invitationEmailSchema = z
  .string()
  .trim()
  .toLowerCase()
  .email("Enter an email address in the form name@example.com.")
  .max(EMAIL_MAX_LENGTH, `Use ${EMAIL_MAX_LENGTH} characters or fewer.`);

// Owner is deliberately absent: an invitation can never grant ownership, and
// exactly one active owner is enforced separately (ORG-03).
export const invitationRoleSchema = z.enum(INVITATION_ROLES, {
  error: "Choose admin, agent or customer.",
});

// 32 random bytes encode to 43 unpadded base64url characters.
export const invitationTokenSchema = z
  .string()
  .regex(/^[A-Za-z0-9_-]{43}$/, "That invitation link is not valid.");

export const invitationIdSchema = z.uuid(
  "That invitation could not be identified.",
);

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

export type InvitationFieldErrors = { email?: string; role?: string };

// First validation message per known field wins; other paths are ignored.
export function fieldErrorsFromIssues(
  issues: { path: PropertyKey[]; message: string }[],
): InvitationFieldErrors {
  const errors: InvitationFieldErrors = {};

  for (const issue of issues) {
    const field = issue.path[0];
    if (field === "email" && !errors.email) {
      errors.email = issue.message;
    }
    if (field === "role" && !errors.role) {
      errors.role = issue.message;
    }
  }

  return errors;
}
