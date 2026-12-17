import { z } from "zod";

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
  .min(1, "Enter an organisation name.")
  .max(NAME_MAX_LENGTH, `Use ${NAME_MAX_LENGTH} characters or fewer.`);

export const organizationSlugSchema = z
  .string()
  .trim()
  .min(1, "Enter an organisation address.")
  .max(SLUG_MAX_LENGTH, `Use ${SLUG_MAX_LENGTH} characters or fewer.`)
  .regex(SLUG_PATTERN, "Use lowercase letters, numbers and hyphens only.")
  .refine(
    (slug) => !RESERVED_SLUGS.has(slug),
    "That address is reserved. Choose another.",
  );

export const organizationIdSchema = z
  .string()
  .uuid("That organisation could not be identified.");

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
});

export type UpdateOrganizationInput = z.infer<
  typeof updateOrganizationInputSchema
>;

export const updateOrganizationTargetSchema = z.object({
  organizationId: organizationIdSchema,
});

export type UpdateOrganizationTarget = z.infer<
  typeof updateOrganizationTargetSchema
>;

export type OrganizationFieldErrors = { name?: string; slug?: string };

// First validation message per known field wins; other paths are ignored.
export function fieldErrorsFromIssues(
  issues: { path: PropertyKey[]; message: string }[],
): OrganizationFieldErrors {
  const errors: OrganizationFieldErrors = {};

  for (const issue of issues) {
    const field = issue.path[0];
    if (field === "name" && !errors.name) {
      errors.name = issue.message;
    }
    if (field === "slug" && !errors.slug) {
      errors.slug = issue.message;
    }
  }

  return errors;
}
