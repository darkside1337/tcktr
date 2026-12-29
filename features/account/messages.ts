// Browser-safe account message contract: stable codes -> English catalog keys.
// No server-only, database, Node or next-intl server imports.
import {
  resolveMessage,
  type MessageTranslator,
} from "@/lib/i18n/error-message";
import type { MessageKey } from "@/lib/i18n/message-key";
import type { ErrorParams } from "@/lib/observability/errors";

export type AccountErrorCode =
  | "session_expired"
  | "profile_validation"
  | "profile_unknown"
  | "avatar_validation"
  | "avatar_unknown"
  | "avatar_remove_unknown"
  | "delete_validation"
  | "delete_mismatch"
  | "delete_owner_block"
  | "delete_unknown"
  | "delete_incomplete"
  | "profile_not_found"
  | "profile_no_longer_updatable"
  | "avatar_too_large"
  | "avatar_invalid_type"
  | "avatar_signature_mismatch"
  | "deletion_incomplete"
  | "display_name_required"
  | "display_name_too_long"
  | "display_name_invalid"
  | "confirmation_required"
  | "confirmation_too_long"
  | "confirmation_mismatch"
  | "unauthenticated"
  | "forbidden"
  | "not_found";

// Exhaustive by annotation: a missing or extra code fails to compile.
export const ACCOUNT_MESSAGE_KEYS: Record<AccountErrorCode, MessageKey> = {
  session_expired: "Account.Errors.sessionExpired",
  profile_validation: "Account.Errors.profileValidation",
  profile_unknown: "Account.Errors.profileUnknown",
  avatar_validation: "Account.Errors.avatarValidation",
  avatar_unknown: "Account.Errors.avatarUnknown",
  avatar_remove_unknown: "Account.Errors.avatarRemoveUnknown",
  delete_validation: "Account.Errors.deleteValidation",
  delete_mismatch: "Account.Errors.deleteMismatch",
  delete_owner_block: "Account.Errors.deleteOwnerBlock",
  delete_unknown: "Account.Errors.deleteUnknown",
  delete_incomplete: "Account.Errors.deleteIncomplete",
  profile_not_found: "Account.Errors.profileNotFound",
  profile_no_longer_updatable: "Account.Errors.profileNoLongerUpdatable",
  avatar_too_large: "Account.Errors.avatarTooLarge",
  avatar_invalid_type: "Account.Errors.avatarInvalidType",
  avatar_signature_mismatch: "Account.Errors.avatarSignatureMismatch",
  deletion_incomplete: "Account.Errors.deleteIncomplete",
  display_name_required: "Account.Validation.displayNameRequired",
  display_name_too_long: "Account.Validation.displayNameTooLong",
  display_name_invalid: "Account.Validation.displayNameRequired",
  confirmation_required: "Account.Validation.confirmationRequired",
  confirmation_too_long: "Account.Validation.confirmationTooLong",
  confirmation_mismatch: "Account.Errors.deleteMismatch",
  unauthenticated: "Account.Errors.sessionExpired",
  forbidden: "Account.Errors.profileNoLongerUpdatable",
  not_found: "Account.Errors.profileNotFound",
};

export type AccountValidationCode =
  | "display_name_required"
  | "display_name_too_long"
  | "confirmation_required"
  | "confirmation_too_long";

const VALIDATION_CODES: readonly AccountValidationCode[] = [
  "display_name_required",
  "display_name_too_long",
  "confirmation_required",
  "confirmation_too_long",
];

export function isAccountValidationCode(
  value: string,
): value is AccountValidationCode {
  return (VALIDATION_CODES as readonly string[]).includes(value);
}

// Type-checked Zod message helper: schemas store a code, never English copy.
export function validationCode(
  code: AccountValidationCode,
): AccountValidationCode {
  return code;
}

export type AccountFieldErrorCodes = {
  displayName?: AccountValidationCode;
  confirmation?: AccountValidationCode;
};

type IssueLike = {
  path: readonly PropertyKey[];
  message: string;
};

function firstFieldCode(
  issues: readonly IssueLike[],
  field: string,
  fallback: AccountValidationCode,
): AccountValidationCode {
  for (const issue of issues) {
    if (issue.path[0] === field && isAccountValidationCode(issue.message)) {
      return issue.message;
    }
  }
  return fallback;
}

export function profileFieldErrorCodes(
  issues: readonly IssueLike[],
): Pick<AccountFieldErrorCodes, "displayName"> {
  return {
    displayName: firstFieldCode(issues, "displayName", "display_name_required"),
  };
}

export function deleteAccountFieldErrorCodes(
  issues: readonly IssueLike[],
): Pick<AccountFieldErrorCodes, "confirmation"> {
  return {
    confirmation: firstFieldCode(
      issues,
      "confirmation",
      "confirmation_required",
    ),
  };
}

export function resolveAccountMessage(
  t: MessageTranslator,
  code: AccountErrorCode,
  params?: ErrorParams,
): string {
  return resolveMessage(t, ACCOUNT_MESSAGE_KEYS, code, params);
}
