"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { ensureProfile } from "@/lib/auth/ensure-profile";
import { requireUser } from "@/lib/auth/server";
import type { VerifiedClaims } from "@/lib/db/with-user-transaction";
import { errorCodeOrFallback } from "@/lib/i18n/error-message";
import { getActionTranslator } from "@/lib/i18n/server";
import {
  ConflictError,
  ForbiddenError,
  NotFoundError,
  OrganizationChangedError,
  ProfileDeletedError,
  UnauthenticatedError,
  ValidationError,
  isCodedError,
} from "@/lib/observability/errors";
import { logError } from "@/lib/observability/logger";
import {
  createOrganization,
  updateOrganization,
  type UpdatedOrganization,
} from "./mutations";
import { ORGANIZATIONS_MESSAGE_KEYS } from "./messages";
import {
  createOrganizationInputSchema,
  fieldErrorsFromIssues,
  organizationIdSchema,
  organizationSlugSchema,
  resolveFieldErrors,
  resolveOrganizationCode,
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
  expectedName: string;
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
  const t = await getActionTranslator();
  const values = readValues(formData);
  let created: { organizationId: string; slug: string };

  try {
    const user = await requireUser();
    await ensureProfile(user);

    const parsed = createOrganizationInputSchema.safeParse(values);
    if (!parsed.success) {
      const fieldErrors = resolveFieldErrors(
        t,
        fieldErrorsFromIssues(parsed.error.issues),
      );

      return errorState(
        "validation",
        values,
        resolveOrganizationCode(t, "summary"),
        fieldErrors,
      );
    }

    created = await createOrganization(claimsForUser(user), parsed.data);
  } catch (error) {
    if (error instanceof UnauthenticatedError) {
      return errorState(
        "unauthenticated",
        values,
        resolveOrganizationCode(t, "sessionExpired"),
      );
    }

    if (error instanceof ProfileDeletedError) {
      return errorState(
        "profile-deleted",
        values,
        resolveOrganizationCode(t, "profileDeleted"),
      );
    }

    if (error instanceof ConflictError) {
      return errorState(
        "conflict",
        values,
        resolveOrganizationCode(t, "createConflict"),
        { slug: resolveOrganizationCode(t, "createConflictSlugField") },
      );
    }

    if (error instanceof ValidationError) {
      const code = errorCodeOrFallback(
        error,
        ORGANIZATIONS_MESSAGE_KEYS,
        "invalidOrganization",
      );
      return errorState(
        "validation",
        values,
        resolveOrganizationCode(t, code, error.params),
      );
    }

    if (!isCodedError(error)) {
      await logError("action.organizations.create.failed", error, {
        action: "createOrganizationAction",
      });
    }
    return errorState(
      "unknown",
      values,
      resolveOrganizationCode(t, "createUnknown"),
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
  const expectedName = formData.get("expectedName");

  return {
    organizationId: typeof organizationId === "string" ? organizationId : "",
    name: typeof name === "string" ? name : "",
    slug: typeof slug === "string" ? slug : "",
    expectedSlug: typeof expectedSlug === "string" ? expectedSlug : "",
    expectedName: typeof expectedName === "string" ? expectedName : "",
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

export async function updateOrganizationAction(
  _prevState: UpdateOrganizationActionState,
  formData: FormData,
): Promise<UpdateOrganizationActionState> {
  const t = await getActionTranslator();
  const values = readUpdateValues(formData);
  let updated: UpdatedOrganization;

  try {
    const target = organizationIdSchema.safeParse(values.organizationId);
    const parsed = updateOrganizationInputSchema.safeParse({
      name: values.name,
      slug: values.slug,
      expectedSlug: values.expectedSlug,
      expectedName: values.expectedName,
    });

    if (!target.success || !parsed.success) {
      const fieldErrors: OrganizationFieldErrors = parsed.success
        ? {}
        : resolveFieldErrors(t, fieldErrorsFromIssues(parsed.error.issues));

      const count = Object.keys(fieldErrors).length;
      return updateErrorState(
        "validation",
        values,
        count > 0
          ? resolveOrganizationCode(t, "fieldCount", { count })
          : resolveOrganizationCode(t, "organizationNotFound"),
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
        resolveOrganizationCode(t, "sessionExpired"),
      );
    }

    if (error instanceof OrganizationChangedError) {
      return updateErrorState(
        "stale",
        values,
        resolveOrganizationCode(t, "stale"),
      );
    }

    if (error instanceof ConflictError) {
      const suggestedSlug = `${values.slug.trim()}-hq`;
      const canSuggest =
        suggestedSlug.length <= SLUG_MAX_LENGTH &&
        organizationSlugSchema.safeParse(suggestedSlug).success;

      return updateErrorState(
        "conflict",
        values,
        resolveOrganizationCode(t, "updateConflict"),
        {
          slug: canSuggest
            ? resolveOrganizationCode(t, "addressInUseSuggestion", {
                slug: suggestedSlug,
              })
            : resolveOrganizationCode(t, "addressInUse"),
        },
      );
    }

    // Forbidden and Not Found share one notice so the response cannot be used
    // to probe whether an organisation exists.
    if (error instanceof ForbiddenError || error instanceof NotFoundError) {
      return updateErrorState(
        error instanceof ForbiddenError ? "forbidden" : "not-found",
        values,
        resolveOrganizationCode(t, "updateForbidden"),
      );
    }

    if (error instanceof ValidationError) {
      const code = errorCodeOrFallback(
        error,
        ORGANIZATIONS_MESSAGE_KEYS,
        "invalidOrganization",
      );
      return updateErrorState(
        "validation",
        values,
        resolveOrganizationCode(t, code, error.params),
      );
    }

    if (!isCodedError(error)) {
      await logError("action.organizations.update.failed", error, {
        action: "updateOrganizationAction",
      });
    }
    return updateErrorState(
      "unknown",
      values,
      resolveOrganizationCode(t, "updateUnknown"),
    );
  }

  revalidatePath("/organisations");
  revalidatePath("/o/[orgSlug]", "layout");
  revalidatePath("/o/[orgSlug]/settings", "page");
  redirect(`/o/${updated.slug}/settings?saved=1`);
}
