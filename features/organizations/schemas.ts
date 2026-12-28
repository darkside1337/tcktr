import { z } from "zod";
import { resolveMessage } from "@/lib/i18n/error-message";
import type { MessageTranslator } from "@/lib/i18n/error-message";
import type { ErrorParams } from "@/lib/observability/errors";
import {
  isOrganizationsValidationCode,
  issueCodeFromMessage,
  ORGANIZATIONS_MESSAGE_KEYS,
  validationCode,
  type OrganizationsErrorCode,
  type OrganizationsValidationCode,
} from "./messages";

// Browser-safe: no server-only, database or Node imports. The create dialog and
// the Server Action share these schemas and the derived-slug helper.

export const NAME_MAX_LENGTH = 80;
export const SLUG_MAX_LENGTH = 64;

// Route words a slug must never shadow. `organisations` is the picker itself;
// `o`, `login`, `auth`, `api`, `account`, `invite` and `_next` are reserved
// paths; `design-system` is an internal route.
export const RESERVED_SLUGS: ReadonlySet<string> = new Set([
  "login",
  "auth",
  "organisations",
  "o",
  "api",
  "account",
  "invite",
  "design-system",
  "_next",
]);

const SLUG_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

export function deriveSlug(name: string): string {
  const slug = name
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");

  return slug.slice(0, SLUG_MAX_LENGTH).replace(/-+$/, "");
}

export const organizationNameSchema = z
  .string()
  .trim()
  .min(1, validationCode("nameRequired"))
  .max(NAME_MAX_LENGTH, validationCode("nameTooLong"));

export const organizationSlugSchema = z
  .string()
  .trim()
  .min(1, validationCode("slugRequired"))
  .max(SLUG_MAX_LENGTH, validationCode("slugTooLong"))
  .regex(SLUG_PATTERN, validationCode("slugInvalid"))
  .refine((slug) => !RESERVED_SLUGS.has(slug), validationCode("slugReserved"));

export const organizationIdSchema = z
  .string()
  .uuid(validationCode("organizationIdInvalid"));

export const createOrganizationInputSchema = z.object({
  name: organizationNameSchema,
  slug: organizationSlugSchema,
});

export type CreateOrganizationInput = z.infer<
  typeof createOrganizationInputSchema
>;

export const updateOrganizationInputSchema = z.object({
  name: organizationNameSchema,
  slug: organizationSlugSchema,
  expectedSlug: organizationSlugSchema,
  expectedName: organizationNameSchema,
});

export type UpdateOrganizationInput = z.infer<
  typeof updateOrganizationInputSchema
>;

// English strings returned in action state (the UI contract stays unchanged).
export type OrganizationFieldErrors = { name?: string; slug?: string };

// Stable codes derived from Zod issues, safe to store or compare.
export type OrganizationFieldErrorCodes = {
  name?: OrganizationsValidationCode;
  slug?: OrganizationsValidationCode;
};

// First validation code per known field wins; other paths and unrecognised
// messages are ignored so no English text can leak through.
export function fieldErrorsFromIssues(
  issues: {
    path: PropertyKey[];
    message: string;
  }[],
): OrganizationFieldErrorCodes {
  const errors: OrganizationFieldErrorCodes = {};

  for (const issue of issues) {
    const field = issue.path[0];
    if (!isOrganizationsValidationCode(issue.message)) {
      continue;
    }
    if (field === "name" && !errors.name) {
      errors.name = issue.message;
    }
    if (field === "slug" && !errors.slug) {
      errors.slug = issue.message;
    }
  }

  return errors;
}

// ICU params that come from schema constants rather than the issue itself.
const VALIDATION_PARAMS: Partial<
  Record<OrganizationsValidationCode, ErrorParams>
> = {
  nameTooLong: { max: NAME_MAX_LENGTH },
  slugTooLong: { max: SLUG_MAX_LENGTH },
};

export function resolveValidationCode(
  t: MessageTranslator,
  code: OrganizationsValidationCode,
  params?: ErrorParams,
): string {
  return resolveMessage(t, ORGANIZATIONS_MESSAGE_KEYS, code, {
    ...VALIDATION_PARAMS[code],
    ...params,
  });
}

export function resolveOrganizationCode(
  t: MessageTranslator,
  code: OrganizationsErrorCode,
  params?: ErrorParams,
): string {
  return isOrganizationsValidationCode(code)
    ? resolveValidationCode(t, code, params)
    : resolveMessage(t, ORGANIZATIONS_MESSAGE_KEYS, code, params);
}

export function resolveFieldErrors(
  t: MessageTranslator,
  codes: OrganizationFieldErrorCodes,
): OrganizationFieldErrors {
  return {
    ...(codes.name ? { name: resolveValidationCode(t, codes.name) } : {}),
    ...(codes.slug ? { slug: resolveValidationCode(t, codes.slug) } : {}),
  };
}

// Mutation-side helper: the first issue's code, or the generic fallback.
export function validationErrorCode(
  issues: { message: string }[],
): OrganizationsErrorCode {
  const issue = issues[0];
  return issue ? issueCodeFromMessage(issue) : "invalidOrganization";
}
