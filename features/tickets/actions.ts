"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { requireUser } from "../../lib/auth/server";
import type { VerifiedClaims } from "../../lib/db/with-user-transaction";
import {
  ConflictError,
  ForbiddenError,
  IneligibleAssigneeError,
  RateLimitError,
  UnauthenticatedError,
  ValidationError,
  VersionConflictError,
} from "../../lib/observability/errors";
import { formatRetryAfterMinutes } from "../../lib/rate-limit";
import {
  resolveOrganizationForClaims,
  type ResolvedOrganization,
} from "../../lib/tenant/resolve-organization";
import { assignTicket, createTicket, updateTicket } from "./mutations";
import {
  assignmentInputSchema,
  createTicketInputSchema,
  ticketUpdateInputSchema,
  type AssignTicketActionState,
  type TicketFieldErrors,
  type UpdateTicketActionState,
} from "./schemas";

const VALIDATION_SUMMARY_NOTICE = "Check your request and try again.";
const SESSION_EXPIRED_NOTICE =
  "Your session has expired. Sign in again and try again.";
const CREATE_FAILURE_NOTICE =
  "Your request could not be created. Nothing was created. Try again.";
const TICKETS_PATH = "/o/[orgSlug]/tickets";
const TICKET_DETAIL_PATH = "/o/[orgSlug]/tickets/[ticketNumber]";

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

async function resolveActiveOrganization(
  claims: VerifiedClaims,
  organizationSlug: string,
): Promise<ResolvedOrganization> {
  const organization = await resolveOrganizationForClaims(
    claims,
    organizationSlug,
  );
  if (!organization || organization.membership.status !== "active") {
    throw new ForbiddenError();
  }
  return organization;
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

function readAttachmentIds(formData: FormData): string[] | undefined {
  const values = formData.getAll("attachmentIds");
  if (values.length === 0) {
    return undefined;
  }
  return values.map((value) => (typeof value === "string" ? value : ""));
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
  const attachmentIds = readAttachmentIds(formData);
  let created!: Awaited<ReturnType<typeof createTicket>>;
  let organizationSlug!: string;

  try {
    const parsed = createTicketInputSchema.safeParse({
      subject: values.subject,
      description: values.description,
      idempotencyKey: values.idempotencyKey,
      ...(attachmentIds !== undefined ? { attachmentIds } : {}),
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
    if (error instanceof ValidationError) {
      return errorState("validation", values, VALIDATION_SUMMARY_NOTICE);
    }

    return errorState("unknown", values, CREATE_FAILURE_NOTICE);
  }

  revalidatePath(TICKETS_PATH, "page");
  redirect(`/o/${organizationSlug}/tickets/${created.number}`);
}

const ASSIGNMENT_FAILED_NOTICE = {
  title: "The assignee could not be changed",
  body: "Nothing was changed. Try again.",
} as const;

const UNAUTHENTICATED_NOTICE = {
  title: SESSION_EXPIRED_NOTICE,
  body: "",
  action: "sign-in",
} as const;

export async function assignTicketAction(
  _previous: AssignTicketActionState,
  formData: FormData,
): Promise<AssignTicketActionState> {
  const organizationSlug = stringField(formData, "orgSlug");

  try {
    const parsedTicketId = z
      .uuid()
      .safeParse(stringField(formData, "ticketId"));
    const parsedInput = assignmentInputSchema.safeParse({
      assigneeUserId: stringField(formData, "assigneeUserId"),
      version: stringField(formData, "version"),
    });
    if (!parsedTicketId.success || !parsedInput.success) {
      return {
        status: "error",
        code: "failed",
        notice: ASSIGNMENT_FAILED_NOTICE,
      };
    }
    const ticketId = parsedTicketId.data;
    const input = parsedInput.data;

    const user = await requireUser();
    const claims = claimsForUser(user);
    const organization = await resolveActiveOrganization(
      claims,
      organizationSlug,
    );

    const result = await assignTicket(
      claims,
      organization.organization.id,
      ticketId,
      input,
    );

    if (result.changed) {
      revalidatePath(TICKET_DETAIL_PATH, "page");
      revalidatePath(TICKETS_PATH, "page");
    }

    return {
      status: "updated",
      assignee: result.assignee,
      version: result.version,
      changed: result.changed,
    };
  } catch (error) {
    if (error instanceof IneligibleAssigneeError) {
      return {
        status: "error",
        code: "ineligible",
        notice: {
          title: "That member is no longer eligible",
          body: "Nothing was changed. Choose another assignee.",
        },
      };
    }
    if (error instanceof ConflictError) {
      return {
        status: "error",
        code: "conflict",
        notice: {
          title: "This ticket changed while you were working",
          body: "Review the latest before changing the assignee.",
          action: "review-latest",
        },
      };
    }
    if (error instanceof UnauthenticatedError) {
      return {
        status: "error",
        code: "unauthenticated",
        notice: UNAUTHENTICATED_NOTICE,
      };
    }

    return {
      status: "error",
      code: "failed",
      notice: ASSIGNMENT_FAILED_NOTICE,
    };
  }
}

const UPDATE_GENERIC_FAILURE_NOTICE = {
  title: "The ticket could not be updated",
  body: "Nothing was changed. Try again.",
} as const;
const UPDATE_STATUS_FAILURE_NOTICE = {
  title: "The status could not be changed",
  body: "Nothing was changed. Try again.",
} as const;
const UPDATE_PRIORITY_FAILURE_NOTICE = {
  title: "The priority could not be changed",
  body: "Nothing was changed. Try again.",
} as const;
const UPDATE_CONFLICT_NOTICE = {
  title: "This ticket changed while you were working",
  body: "A teammate updated the ticket after you opened it. Review the latest before making changes.",
  action: "review-latest",
} as const;

export async function updateTicketAction(
  _previous: UpdateTicketActionState,
  formData: FormData,
): Promise<UpdateTicketActionState> {
  const organizationSlug = stringField(formData, "orgSlug");
  const rawField = stringField(formData, "field");
  const rawInput =
    rawField === "status"
      ? {
          field: "status",
          status: stringField(formData, "status"),
          version: stringField(formData, "version"),
        }
      : rawField === "priority"
        ? {
            field: "priority",
            priority: stringField(formData, "priority"),
            version: stringField(formData, "version"),
          }
        : { field: rawField, version: stringField(formData, "version") };

  const parsedTicketId = z.uuid().safeParse(stringField(formData, "ticketId"));
  const parsedInput = ticketUpdateInputSchema.safeParse(rawInput);
  if (!parsedTicketId.success || !parsedInput.success) {
    return {
      status: "error",
      code: "failed",
      notice: UPDATE_GENERIC_FAILURE_NOTICE,
    };
  }
  const ticketId = parsedTicketId.data;
  const input = parsedInput.data;

  try {
    const user = await requireUser();
    const claims = claimsForUser(user);
    const organization = await resolveActiveOrganization(
      claims,
      organizationSlug,
    );

    const result = await updateTicket(
      claims,
      organization.organization.id,
      ticketId,
      input,
    );

    if (result.changed) {
      revalidatePath(TICKET_DETAIL_PATH, "page");
      revalidatePath(TICKETS_PATH, "page");
    }

    return {
      status: "updated",
      field: input.field,
      ticketStatus: result.status,
      priority: result.priority,
      version: result.version,
      changed: result.changed,
    };
  } catch (error) {
    if (error instanceof VersionConflictError) {
      return {
        status: "error",
        code: "conflict",
        notice: UPDATE_CONFLICT_NOTICE,
      };
    }
    if (error instanceof UnauthenticatedError) {
      return {
        status: "error",
        code: "unauthenticated",
        notice: UNAUTHENTICATED_NOTICE,
      };
    }
    return {
      status: "error",
      code: "failed",
      notice:
        input.field === "priority"
          ? UPDATE_PRIORITY_FAILURE_NOTICE
          : UPDATE_STATUS_FAILURE_NOTICE,
    };
  }
}
