"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { ensureProfile } from "../../lib/auth/ensure-profile";
import { requireUser } from "../../lib/auth/server";
import type { VerifiedClaims } from "../../lib/db/with-user-transaction";
import {
  ConflictError,
  UnauthenticatedError,
  ValidationError,
} from "../../lib/observability/errors";
import { createOrganization } from "./mutations";
import { createOrganizationInputSchema } from "./schemas";

export type OrganizationFormValues = {
  name: string;
  slug: string;
};

export type CreateOrganizationActionErrorCode =
  "validation" | "conflict" | "unauthenticated" | "unknown";

export type CreateOrganizationActionState =
  | { status: "idle" }
  | {
      status: "error";
      code: CreateOrganizationActionErrorCode;
      fieldErrors: { name?: string; slug?: string };
      notice: string;
      values: OrganizationFormValues;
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
  fieldErrors: { name?: string; slug?: string } = {},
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
      const fieldErrors: { name?: string; slug?: string } = {};
      for (const issue of parsed.error.issues) {
        const field = issue.path[0];
        if (field === "name" && !fieldErrors.name) {
          fieldErrors.name = issue.message;
        }
        if (field === "slug" && !fieldErrors.slug) {
          fieldErrors.slug = issue.message;
        }
      }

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
