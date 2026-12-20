import type { MessageKey } from "@/lib/i18n/message-key";

// Browser-safe error contract for organisations: stable codes and their
// catalog keys only. No English copy, no server-only imports, so the settings
// form can map codes with the same table the actions use.

export const ORGANIZATIONS_VALIDATION_CODES = [
  "summary",
  "fieldCount",
  "fieldsBeforeSave",
  "nameRequired",
  "nameTooLong",
  "slugRequired",
  "slugTooLong",
  "slugInvalid",
  "slugReserved",
  "organizationIdInvalid",
] as const;

export type OrganizationsValidationCode =
  (typeof ORGANIZATIONS_VALIDATION_CODES)[number];

export type OrganizationsErrorCode =
  | "sessionExpired"
  | "profileDeleted"
  | "createConflict"
  | "createConflictSlugField"
  | "createUnknown"
  | "organizationNotFound"
  | "stale"
  | "updateConflict"
  | "updateForbidden"
  | "updateUnknown"
  | "addressInUse"
  | "addressInUseSuggestion"
  | "invalidOrganization"
  | OrganizationsValidationCode;

// Exhaustive by annotation: a missing or renamed catalog key is a type error.
export const ORGANIZATIONS_MESSAGE_KEYS: Record<
  OrganizationsErrorCode,
  MessageKey
> = {
  sessionExpired: "Organizations.Errors.sessionExpired",
  profileDeleted: "Organizations.Errors.profileDeleted",
  createConflict: "Organizations.Errors.createConflict",
  createConflictSlugField: "Organizations.Errors.createConflictSlugField",
  createUnknown: "Organizations.Errors.createUnknown",
  organizationNotFound: "Organizations.Errors.organizationNotFound",
  stale: "Organizations.Errors.stale",
  updateConflict: "Organizations.Errors.updateConflict",
  updateForbidden: "Organizations.Errors.updateForbidden",
  updateUnknown: "Organizations.Errors.updateUnknown",
  addressInUse: "Organizations.Errors.addressInUse",
  addressInUseSuggestion: "Organizations.Errors.addressInUseSuggestion",
  invalidOrganization: "Organizations.Errors.invalidOrganization",
  summary: "Organizations.Validation.summary",
  fieldCount: "Organizations.Validation.fieldCount",
  fieldsBeforeSave: "Organizations.Validation.fieldsBeforeSave",
  nameRequired: "Organizations.Validation.nameRequired",
  nameTooLong: "Organizations.Validation.nameTooLong",
  slugRequired: "Organizations.Validation.slugRequired",
  slugTooLong: "Organizations.Validation.slugTooLong",
  slugInvalid: "Organizations.Validation.slugInvalid",
  slugReserved: "Organizations.Validation.slugReserved",
  organizationIdInvalid: "Organizations.Validation.organizationIdInvalid",
};

const VALIDATION_CODE_SET: ReadonlySet<string> = new Set(
  ORGANIZATIONS_VALIDATION_CODES,
);

export function isOrganizationsValidationCode(
  value: string,
): value is OrganizationsValidationCode {
  return VALIDATION_CODE_SET.has(value);
}

// Marks a Zod message as a stable code; the type keeps typos out of schemas.
export function validationCode(
  code: OrganizationsValidationCode,
): OrganizationsValidationCode {
  return code;
}

// Zod issues carry codes in their message slot. Anything unrecognised (a
// default Zod message, for example) falls back to the catalog's generic key.
export function issueCodeFromMessage(issue: {
  message: string;
}): OrganizationsErrorCode {
  return isOrganizationsValidationCode(issue.message)
    ? issue.message
    : "invalidOrganization";
}
