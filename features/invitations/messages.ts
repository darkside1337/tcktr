import type { MessageKey } from "@/lib/i18n/message-key";
import {
  resolveMessage,
  type MessageTranslator,
} from "@/lib/i18n/error-message";
import type { ErrorParams } from "@/lib/observability/errors";

// Browser-safe error contract for invitations: stable codes and their catalog
// keys only. No English copy and no server-only imports, so the create form can
// map codes with the same table the actions use.

export const EMAIL_MAX_LENGTH = 254;

export const INVITATIONS_VALIDATION_CODES = [
  "summary",
  "checkDetails",
  "emailInvalid",
  "emailTooLong",
  "roleInvalid",
  "tokenInvalid",
  "invitationIdInvalid",
] as const;

export type InvitationsValidationCode =
  (typeof INVITATIONS_VALIDATION_CODES)[number];

export type InvitationsErrorCode =
  | "appUrlMissing"
  | "createUnknown"
  | "regenerateUnknown"
  | "sessionExpired"
  | "emailPending"
  | "resendConflict"
  | "adminOnly"
  | "acceptUnknown"
  | "revokeUnknown"
  | "revokeConflict"
  | "rateLimit"
  | "organizationNotFound"
  | "invitationNotFound"
  | "invitationGone"
  | "invalidLink"
  | "profileDeleted"
  | "forbiddenAccept"
  | "notFoundAccept"
  | "acceptanceExpiredTitle"
  | "acceptanceExpiredBody"
  | "acceptanceRevokedTitle"
  | "acceptanceRevokedBody"
  | "acceptanceAlreadyAcceptedTitle"
  | "acceptanceAlreadyAcceptedBody"
  | "acceptanceRoleConflictTitle"
  | "acceptanceRoleConflictBody"
  | "acceptanceAssignedTicketsTitle"
  | "acceptanceAssignedTicketsBody"
  | "invalidInvitation"
  | InvitationsValidationCode;

// Exhaustive by annotation: a missing or renamed catalog key is a type error.
export const INVITATIONS_MESSAGE_KEYS: Record<
  InvitationsErrorCode,
  MessageKey
> = {
  appUrlMissing: "Invitations.Errors.appUrlMissing",
  createUnknown: "Invitations.Errors.createUnknown",
  regenerateUnknown: "Invitations.Errors.regenerateUnknown",
  sessionExpired: "Invitations.Errors.sessionExpired",
  emailPending: "Invitations.Errors.emailPending",
  resendConflict: "Invitations.Errors.resendConflict",
  adminOnly: "Invitations.Errors.adminOnly",
  acceptUnknown: "Invitations.Errors.acceptUnknown",
  revokeUnknown: "Invitations.Errors.revokeUnknown",
  revokeConflict: "Invitations.Errors.revokeConflict",
  rateLimit: "Invitations.Errors.rateLimit",
  organizationNotFound: "Invitations.Errors.organizationNotFound",
  invitationNotFound: "Invitations.Errors.invitationNotFound",
  invitationGone: "Invitations.Errors.invitationGone",
  invalidLink: "Invitations.Errors.invalidLink",
  profileDeleted: "Invitations.Errors.profileDeleted",
  forbiddenAccept: "Invitations.Errors.forbiddenAccept",
  notFoundAccept: "Invitations.Errors.notFoundAccept",
  acceptanceExpiredTitle: "Invitations.Errors.acceptanceExpiredTitle",
  acceptanceExpiredBody: "Invitations.Errors.acceptanceExpiredBody",
  acceptanceRevokedTitle: "Invitations.Errors.acceptanceRevokedTitle",
  acceptanceRevokedBody: "Invitations.Errors.acceptanceRevokedBody",
  acceptanceAlreadyAcceptedTitle:
    "Invitations.Errors.acceptanceAlreadyAcceptedTitle",
  acceptanceAlreadyAcceptedBody:
    "Invitations.Errors.acceptanceAlreadyAcceptedBody",
  acceptanceRoleConflictTitle: "Invitations.Errors.acceptanceRoleConflictTitle",
  acceptanceRoleConflictBody: "Invitations.Errors.acceptanceRoleConflictBody",
  acceptanceAssignedTicketsTitle:
    "Invitations.Errors.acceptanceAssignedTicketsTitle",
  acceptanceAssignedTicketsBody:
    "Invitations.Errors.acceptanceAssignedTicketsBody",
  invalidInvitation: "Invitations.Errors.invalidInvitation",
  summary: "Invitations.Validation.summary",
  checkDetails: "Invitations.Validation.checkDetails",
  emailInvalid: "Invitations.Validation.emailInvalid",
  emailTooLong: "Invitations.Validation.emailTooLong",
  roleInvalid: "Invitations.Validation.roleInvalid",
  tokenInvalid: "Invitations.Validation.tokenInvalid",
  invitationIdInvalid: "Invitations.Validation.invitationIdInvalid",
};

// Typed conflict codes thrown by the domain. They are identifiers, not copy:
// each action chooses the catalog key that fits its screen.
export const ACCEPTANCE_CONFLICT_CODES = [
  "invitation_expired",
  "invitation_revoked",
  "invitation_already_accepted",
  "membership_role_conflict",
  "membership_has_assigned_tickets",
] as const;

export type AcceptanceConflictCode = (typeof ACCEPTANCE_CONFLICT_CODES)[number];

export type InvitationConflictCode =
  AcceptanceConflictCode | "email_pending" | "invitation_conflict";

const ACCEPTANCE_CONFLICT_CODE_SET: ReadonlySet<string> = new Set(
  ACCEPTANCE_CONFLICT_CODES,
);

export function isAcceptanceConflictCode(
  value: string,
): value is AcceptanceConflictCode {
  return ACCEPTANCE_CONFLICT_CODE_SET.has(value);
}

const VALIDATION_CODE_SET: ReadonlySet<string> = new Set(
  INVITATIONS_VALIDATION_CODES,
);

export function isInvitationsValidationCode(
  value: string,
): value is InvitationsValidationCode {
  return VALIDATION_CODE_SET.has(value);
}

// Marks a Zod message as a stable code; the type keeps typos out of schemas.
export function validationCode(
  code: InvitationsValidationCode,
): InvitationsValidationCode {
  return code;
}

// Zod issues carry codes in their message slot. Anything unrecognised (a
// default Zod message or another feature's code) falls back to the catalog's
// generic key.
export function issueCodeFromMessage(issue: {
  message: string;
}): InvitationsErrorCode {
  return isInvitationsValidationCode(issue.message)
    ? issue.message
    : "invalidInvitation";
}

// ICU params that come from schema constants rather than the issue itself.
const STATIC_MESSAGE_PARAMS: Partial<
  Record<InvitationsErrorCode, ErrorParams>
> = {
  emailTooLong: { max: EMAIL_MAX_LENGTH },
};

export function resolveInvitationsMessage(
  t: MessageTranslator,
  code: InvitationsErrorCode,
  params?: ErrorParams,
): string {
  return resolveMessage(t, INVITATIONS_MESSAGE_KEYS, code, {
    ...STATIC_MESSAGE_PARAMS[code],
    ...params,
  });
}
