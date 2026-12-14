"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireUser } from "../../lib/auth/server";
import type { VerifiedClaims } from "../../lib/db/with-user-transaction";
import {
  ForbiddenError,
  RateLimitError,
  UnauthenticatedError,
} from "../../lib/observability/errors";
import { formatRetryAfterMinutes } from "../../lib/rate-limit";
import { resolveOrganizationForClaims } from "../../lib/tenant/resolve-organization";
import { createTicket } from "./mutations";
import {
  createTicketInputSchema,
  type AssignTicketActionState,
  type TicketFieldErrors,
} from "./schemas";

const VALIDATION_SUMMARY_NOTICE = "Check your request and try again.";
const SESSION_EXPIRED_NOTICE =
  "Your session has expired. Sign in again and try again.";
const CREATE_FAILURE_NOTICE =
  "Your request could not be created. Nothing was created. Try again.";
const TICKETS_PATH = "/o/[orgSlug]/tickets";

export type CreateTicketActionState =
  | { status: "idle" }
  | {
      status: "error";
      code:
        | "validation"
        | "forbidden"
        | "rate-limit"
        | "unauthenticated"
        | "unknown";
      fieldErrors: TicketFieldErrors;
      notice: string;
      values: {
        subject: string;
        description: string;
        idempotencyKey: string;
      };
    };

// One bridge from the fresh Auth user to the transaction claims, matching the
// other feature actions. Actions never call getClaims() again.
function claimsForUser(user: { id: string }): VerifiedClaims {
  return { sub: user.id, claims: { sub: user.id } };
}

type TicketFormValues = {
  subject: string;
  description: string;
  idempotencyKey: string;
};

// FormData carries `string | File | null`; only a string is ever a field value.
function stringField(formData: FormData, name: string): string {
  const value = formData.get(name);
  return typeof value === "string" ? value : "";
}

function readValues(formData: FormData): TicketFormValues {
  return {
    subject: stringField(formData, "subject"),
    description: stringField(formData, "description"),
    idempotencyKey: stringField(formData, "idempotencyKey"),
  };
}

function fieldErrorsFromIssues(
  issues: { path: PropertyKey[]; message: string }[],
): TicketFieldErrors {
  const errors: TicketFieldErrors = {};

  for (const issue of issues) {
    const field = issue.path[0];
    if (field === "subject" && !errors.subject) {
      errors.subject = issue.message;
    }
    if (field === "description" && !errors.description) {
      errors.description = issue.message;
    }
  }

  return errors;
}

function errorState(
  code: Extract<CreateTicketActionState, { status: "error" }>["code"],
  values: TicketFormValues,
  notice: string,
  fieldErrors: TicketFieldErrors = {},
): CreateTicketActionState {
  return { status: "error", code, fieldErrors, notice, values };
}

export async function createTicketAction(
  _previous: CreateTicketActionState,
  formData: FormData,
): Promise<CreateTicketActionState> {
  const values = readValues(formData);
  let created!: Awaited<ReturnType<typeof createTicket>>;
  let organizationSlug!: string;

  try {
    const parsed = createTicketInputSchema.safeParse({
      subject: values.subject,
      description: values.description,
      idempotencyKey: values.idempotencyKey,
    });
    if (!parsed.success) {
      return errorState(
        "validation",
        values,
        VALIDATION_SUMMARY_NOTICE,
        fieldErrorsFromIssues(parsed.error.issues),
      );
    }

    const user = await requireUser();
    const claims = claimsForUser(user);
    // The client never supplies the organisation id; the slug is resolved
    // again under the caller's claims.
    const organization = await resolveOrganizationForClaims(
      claims,
      stringField(formData, "orgSlug"),
    );
    if (
      !organization ||
      organization.membership.role !== "customer" ||
      organization.membership.status !== "active"
    ) {
      throw new ForbiddenError();
    }

    created = await createTicket(
      claims,
      organization.organization.id,
      parsed.data,
    );
    organizationSlug = organization.organization.slug;
  } catch (error) {
    if (error instanceof RateLimitError) {
      return errorState(
        "rate-limit",
        values,
        `You've reached the request limit. Try again in ${formatRetryAfterMinutes(error.retryAfterSeconds)}.`,
      );
    }
    if (error instanceof UnauthenticatedError) {
      return errorState("unauthenticated", values, SESSION_EXPIRED_NOTICE);
    }
    if (error instanceof ForbiddenError) {
      return errorState("forbidden", values, CREATE_FAILURE_NOTICE);
    }

    return errorState("unknown", values, CREATE_FAILURE_NOTICE);
  }

  revalidatePath(TICKETS_PATH, "page");
  redirect(`/o/${organizationSlug}/tickets/${created.number}`);
}

export async function assignTicketAction(
  _previous: AssignTicketActionState,
  _formData: FormData,
): Promise<AssignTicketActionState> {
  return { status: "idle" };
}
