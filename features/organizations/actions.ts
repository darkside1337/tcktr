"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { ensureProfile } from "../../lib/auth/ensure-profile";
import { requireUser } from "../../lib/auth/server";
import type { VerifiedClaims } from "../../lib/db/with-user-transaction";
import {
  ConflictError,
  ForbiddenError,
  NotFoundError,
  OrganizationChangedError,
  ProfileDeletedError,
  UnauthenticatedError,
  ValidationError,
} from "../../lib/observability/errors";
import {
  createOrganization,
  updateOrganization,
  type UpdatedOrganization,
} from "./mutations";
import {
  createOrganizationInputSchema,
  fieldErrorsFromIssues,
  organizationIdSchema,
  organizationSlugSchema,
  updateOrganizationInputSchema,
  SLUG_MAX_LENGTH,
  type OrganizationFieldErrors,
} from "./schemas";

export type OrganizationFormValues = {
  name: string;
  slug: string;
};

export type CreateOrganizationActionErrorCode =
  "validation" | "conflict" | "unauthenticated" | "profile-deleted" | "unknown";

export type CreateOrganizationActionState =
  | { status: "idle" }
  | {
      status: "error";
      code: CreateOrganizationActionErrorCode;
      fieldErrors: OrganizationFieldErrors;
      notice: string;
      values: OrganizationFormValues;
    };

export type UpdateOrganizationFormValues = {
  organizationId: string;
  name: string;
  slug: string;
  expectedSlug: string;
};

export type UpdateOrganizationActionErrorCode =
  | "validation"
  | "conflict"
  | "stale"
  | "forbidden"
  | "not-found"
  | "unauthenticated"
  | "unknown";

export type UpdateOrganizationActionState =
  | { status: "idle" }
  | {
      status: "error";
      code: UpdateOrganizationActionErrorCode;
      fieldErrors: OrganizationFieldErrors;
      notice: string;
      values: UpdateOrganizationFormValues;
    };

function readValues(formData: FormData): OrganizationFormValues {
  const name = formData.get("name");
  const slug = formData.get("slug");

  return {
    name: typeof name === "string" ? name : "",
    slug: typeof slug === "string" ? slug : "",
  };
}

function claimsForUser(user: { id: string }): VerifiedClaims {
  return { sub: user.id, claims: { sub: user.id } };
}

function errorState(
  code: CreateOrganizationActionErrorCode,
  values: OrganizationFormValues,
  notice: string,
  fieldErrors: OrganizationFieldErrors = {},
): CreateOrganizationActionState {
  return { status: "error", code, fieldErrors, notice, values };
}

export async function createOrganizationAction(
  _prevState: CreateOrganizationActionState,
  formData: FormData,
): Promise<CreateOrganizationActionState> {
  const values = readValues(formData);
  let created: { organizationId: string; slug: string };

  try {
    const user = await requireUser();
    await ensureProfile(user);

    const parsed = createOrganizationInputSchema.safeParse(values);
    if (!parsed.success) {
      const fieldErrors = fieldErrorsFromIssues(parsed.error.issues);

      return errorState(
        "validation",
        values,
        "Check the highlighted fields and try again.",
        fieldErrors,
      );
    }

    created = await createOrganization(claimsForUser(user), parsed.data);
  } catch (error) {
    if (error instanceof UnauthenticatedError) {
      return errorState(
        "unauthenticated",
        values,
        "Your session has expired. Sign in again and try again.",
      );
    }

    if (error instanceof ProfileDeletedError) {
      return errorState(
        "profile-deleted",
        values,
        "Account deletion is incomplete. Finish deleting your account before creating an organisation.",
      );
    }

    if (error instanceof ConflictError) {
      return errorState(
        "conflict",
        values,
        "That address is not available. Choose another and try again.",
        {
          slug: "That organisation address is already in use. Choose another.",
        },
      );
    }

    if (error instanceof ValidationError) {
      return errorState("validation", values, error.message);
    }

    return errorState(
      "unknown",
      values,
      "The organisation could not be created. Nothing was changed. Try again.",
    );
  }

  revalidatePath("/organisations");
  revalidatePath("/o/[orgSlug]/tickets", "page");
  redirect(`/o/${created.slug}/tickets`);
}

function readUpdateValues(formData: FormData): UpdateOrganizationFormValues {
  const organizationId = formData.get("organizationId");
  const name = formData.get("name");
  const slug = formData.get("slug");
  const expectedSlug = formData.get("expectedSlug");

  return {
    organizationId: typeof organizationId === "string" ? organizationId : "",
    name: typeof name === "string" ? name : "",
    slug: typeof slug === "string" ? slug : "",
    expectedSlug: typeof expectedSlug === "string" ? expectedSlug : "",
  };
}

function updateErrorState(
  code: UpdateOrganizationActionErrorCode,
  values: UpdateOrganizationFormValues,
  notice: string,
  fieldErrors: OrganizationFieldErrors = {},
): UpdateOrganizationActionState {
  return { status: "error", code, fieldErrors, notice, values };
}

function fieldErrorSummary(count: number): string {
  return count === 1
    ? "Check 1 field and try again."
    : `Check ${count} fields and try again.`;
}

function conflictFieldError(slug: string): string {
  const notice = "That address is already in use.";
  const suggestedSlug = `${slug}-hq`;

  if (
    suggestedSlug.length <= SLUG_MAX_LENGTH &&
    organizationSlugSchema.safeParse(suggestedSlug).success
  ) {
    return `${notice} Try ${suggestedSlug}.`;
  }

  return notice;
}

export async function updateOrganizationAction(
  _prevState: UpdateOrganizationActionState,
  formData: FormData,
): Promise<UpdateOrganizationActionState> {
  const values = readUpdateValues(formData);
  let updated: UpdatedOrganization;

  try {
    const target = organizationIdSchema.safeParse(values.organizationId);
    const parsed = updateOrganizationInputSchema.safeParse({
      name: values.name,
      slug: values.slug,
      expectedSlug: values.expectedSlug,
    });

    if (!target.success || !parsed.success) {
      const fieldErrors: OrganizationFieldErrors = parsed.success
        ? {}
        : fieldErrorsFromIssues(parsed.error.issues);

      const count = Object.keys(fieldErrors).length;
      return updateErrorState(
        "validation",
        values,
        count > 0
          ? fieldErrorSummary(count)
          : "That organisation could not be identified. Reload the page and try again.",
        fieldErrors,
      );
    }

    const user = await requireUser();

    updated = await updateOrganization(
      claimsForUser(user),
      target.data,
      parsed.data,
    );
  } catch (error) {
    if (error instanceof UnauthenticatedError) {
      return updateErrorState(
        "unauthenticated",
        values,
        "Your session has expired. Sign in again and try again.",
      );
    }

    if (error instanceof OrganizationChangedError) {
      return updateErrorState(
        "stale",
        values,
        "This organisation changed while you were working. Reload to see the latest details.",
      );
    }

    if (error instanceof ConflictError) {
      return updateErrorState(
        "conflict",
        values,
        "That address is already in use. Choose another and try again.",
        { slug: conflictFieldError(values.slug.trim()) },
      );
    }

    // Forbidden and Not Found share one notice so the response cannot be used
    // to probe whether an organisation exists.
    if (error instanceof ForbiddenError || error instanceof NotFoundError) {
      return updateErrorState(
        error instanceof ForbiddenError ? "forbidden" : "not-found",
        values,
        "You cannot change these settings.",
      );
    }

    if (error instanceof ValidationError) {
      return updateErrorState("validation", values, error.message);
    }

    return updateErrorState(
      "unknown",
      values,
      "The organisation could not be updated. Nothing was changed. Try again.",
    );
  }

  revalidatePath("/organisations");
  revalidatePath("/o/[orgSlug]", "layout");
  revalidatePath("/o/[orgSlug]/settings", "page");
  redirect(`/o/${updated.slug}/settings?saved=1`);
}
