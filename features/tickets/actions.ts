"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { requireUser } from "@/lib/auth/server";
import type { VerifiedClaims } from "@/lib/db/with-user-transaction";
import {
  ConflictError,
  ForbiddenError,
  IneligibleAssigneeError,
  RateLimitError,
  UnauthenticatedError,
  ValidationError,
  VersionConflictError,
  isCodedError,
} from "@/lib/observability/errors";
import { logError } from "@/lib/observability/logger";
import { retryAfterMinutes } from "@/lib/rate-limit";
import {
  resolveOrganizationForClaims,
  type ResolvedOrganization,
} from "@/lib/tenant/resolve-organization";
import { getActionTranslator } from "@/lib/i18n/server";
import { resolveMessage } from "@/lib/i18n/error-message";
import { assignTicket, createTicket, updateTicket } from "./mutations";
import {
  fieldErrorCodesFromIssues,
  resolveFieldErrors,
  resolveTicketNotice,
  TICKETS_MESSAGE_KEYS,
} from "./messages";
import {
  assignmentInputSchema,
  createTicketInputSchema,
  ticketUpdateInputSchema,
  type AssignTicketActionState,
  type TicketFieldErrors,
  type UpdateTicketActionState,
} from "./schemas";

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
  const t = await getActionTranslator();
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
        resolveMessage(t, TICKETS_MESSAGE_KEYS, "validation"),
        resolveFieldErrors(t, fieldErrorCodesFromIssues(parsed.error.issues)),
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
        resolveMessage(t, TICKETS_MESSAGE_KEYS, "rate_limit", {
          minutes: retryAfterMinutes(error.retryAfterSeconds),
        }),
      );
    }
    if (error instanceof UnauthenticatedError) {
      return errorState(
        "unauthenticated",
        values,
        resolveMessage(t, TICKETS_MESSAGE_KEYS, "unauthenticated"),
      );
    }
    if (error instanceof ForbiddenError) {
      return errorState(
        "forbidden",
        values,
        resolveMessage(t, TICKETS_MESSAGE_KEYS, "create_failed"),
      );
    }
    if (error instanceof ValidationError) {
      return errorState(
        "validation",
        values,
        resolveMessage(t, TICKETS_MESSAGE_KEYS, "validation"),
      );
    }

    if (!isCodedError(error)) {
      await logError("action.tickets.create.failed", error, {
        action: "createTicketAction",
      });
    }
    return errorState(
      "unknown",
      values,
      resolveMessage(t, TICKETS_MESSAGE_KEYS, "create_failed"),
    );
  }

  revalidatePath(TICKETS_PATH, "page");
  redirect(`/o/${organizationSlug}/tickets/${created.number}`);
}

export async function assignTicketAction(
  _previous: AssignTicketActionState,
  formData: FormData,
): Promise<AssignTicketActionState> {
  const t = await getActionTranslator();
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
        notice: resolveTicketNotice(t, "assignment_failed"),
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
        notice: resolveTicketNotice(t, "ineligible"),
      };
    }
    if (error instanceof ConflictError) {
      return {
        status: "error",
        code: "conflict",
        notice: resolveTicketNotice(t, "assign_conflict"),
      };
    }
    if (error instanceof UnauthenticatedError) {
      return {
        status: "error",
        code: "unauthenticated",
        notice: resolveTicketNotice(t, "unauthenticated"),
      };
    }

    if (!isCodedError(error)) {
      await logError("action.tickets.assign.failed", error, {
        action: "assignTicketAction",
      });
    }
    return {
      status: "error",
      code: "failed",
      notice: resolveTicketNotice(t, "assignment_failed"),
    };
  }
}

export async function updateTicketAction(
  _previous: UpdateTicketActionState,
  formData: FormData,
): Promise<UpdateTicketActionState> {
  const t = await getActionTranslator();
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
      notice: resolveTicketNotice(t, "update_failed"),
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
        notice: resolveTicketNotice(t, "update_conflict"),
      };
    }
    if (error instanceof UnauthenticatedError) {
      return {
        status: "error",
        code: "unauthenticated",
        notice: resolveTicketNotice(t, "unauthenticated"),
      };
    }
    if (!isCodedError(error)) {
      await logError("action.tickets.update.failed", error, {
        action: "updateTicketAction",
      });
    }
    return {
      status: "error",
      code: "failed",
      notice: resolveTicketNotice(
        t,
        input.field === "priority" ? "priority_failed" : "status_failed",
      ),
    };
  }
}
