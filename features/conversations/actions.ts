"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireUser } from "../../lib/auth/server";
import type { VerifiedClaims } from "../../lib/db/with-user-transaction";
import {
  ConflictError,
  ForbiddenError,
  NotFoundError,
  RateLimitError,
  UnauthenticatedError,
  ValidationError,
  VersionConflictError,
} from "../../lib/observability/errors";
import { formatRetryAfterMinutes } from "../../lib/rate-limit";
import { resolveOrganizationForClaims } from "../../lib/tenant/resolve-organization";
import { createReply } from "./mutations";
import {
  replyInputSchema,
  type ReplyFieldErrors,
  type ReplyVisibility,
} from "./schemas";

const VALIDATION_SUMMARY_NOTICE = "Check your reply and try again.";
const SESSION_EXPIRED_NOTICE =
  "Your session has expired. Sign in again and try again.";
const PUBLIC_SEND_FAILURE_NOTICE =
  "Your reply could not be sent. Nothing was sent. Try again.";
const INTERNAL_SEND_FAILURE_NOTICE =
  "Your note could not be saved. Nothing was saved. Try again.";
const CUSTOMER_CLOSED_NOTICE = "This request is closed. Staff can reopen it.";
const STAFF_CLOSED_NOTICE = "This ticket is closed. Reopen it to reply.";
const STAFF_CONFLICT_BODY =
  "A teammate updated the ticket after you opened it. Review the latest before you send your reply.";
const CUSTOMER_CONFLICT_BODY =
  "Staff updated your request after you opened it. Review the latest before you send your reply.";
const TICKET_DETAIL_PATH = "/o/[orgSlug]/tickets/[ticketNumber]";

export type ReplyActionState =
  | { status: "idle" }
  | {
      status: "error";
      code:
        | "validation"
        | "closed"
        | "conflict"
        | "forbidden"
        | "rate-limit"
        | "unauthenticated"
        | "unknown";
      notice: string;
      body?: string;
      fieldErrors: ReplyFieldErrors;
      values: {
        body: string;
        visibility: ReplyVisibility;
        idempotencyKey: string;
      };
    }
  | {
      status: "sent";
      messageId: string;
      visibility: ReplyVisibility;
      reopened: boolean;
    };

function claimsForUser(user: { id: string }): VerifiedClaims {
  return { sub: user.id, claims: { sub: user.id } };
}

// FormData carries `string | File | null`; only a string is ever a field value.
function stringField(formData: FormData, name: string): string {
  const value = formData.get(name);
  return typeof value === "string" ? value : "";
}

type ReplyFormValues = {
  body: string;
  visibility: ReplyVisibility;
  idempotencyKey: string;
};

type RawReplyFormValues = {
  body: string;
  visibility: string;
  idempotencyKey: string;
  version: string;
};

function readRawValues(formData: FormData): RawReplyFormValues {
  return {
    body: stringField(formData, "body"),
    visibility: stringField(formData, "visibility"),
    idempotencyKey: stringField(formData, "idempotencyKey"),
    version: stringField(formData, "version"),
  };
}

function readAttachmentIds(formData: FormData): string[] | undefined {
  const values = formData.getAll("attachmentIds");
  if (values.length === 0) {
    return undefined;
  }
  return values.map((value) => (typeof value === "string" ? value : ""));
}

function stateValues(raw: RawReplyFormValues): ReplyFormValues {
  return {
    body: raw.body,
    visibility: raw.visibility === "internal" ? "internal" : "public",
    idempotencyKey: raw.idempotencyKey,
  };
}

function fieldErrorsFromIssues(
  issues: { path: PropertyKey[]; message: string }[],
): ReplyFieldErrors {
  const errors: ReplyFieldErrors = {};

  for (const issue of issues) {
    if (issue.path[0] === "body" && !errors.body) {
      errors.body = issue.message;
    }
  }

  return errors;
}

function sendFailureNotice(visibility: ReplyVisibility): string {
  return visibility === "internal"
    ? INTERNAL_SEND_FAILURE_NOTICE
    : PUBLIC_SEND_FAILURE_NOTICE;
}

function errorState(
  code: Extract<ReplyActionState, { status: "error" }>["code"],
  values: ReplyFormValues,
  notice: string,
  fieldErrors: ReplyFieldErrors = {},
  body?: string,
): ReplyActionState {
  if (body !== undefined) {
    return { status: "error", code, notice, body, fieldErrors, values };
  }
  return { status: "error", code, fieldErrors, notice, values };
}

export async function replyAction(
  _previous: ReplyActionState,
  formData: FormData,
): Promise<ReplyActionState> {
  const raw = readRawValues(formData);
  const values = stateValues(raw);
  let isCustomer = false;
  let posted!: Awaited<ReturnType<typeof createReply>>;

  try {
    const ticketId = stringField(formData, "ticketId");
    const attachmentIds = readAttachmentIds(formData);
    const parsed = replyInputSchema.safeParse({
      ...raw,
      ...(attachmentIds !== undefined ? { attachmentIds } : {}),
    });
    if (!z.uuid().safeParse(ticketId).success || !parsed.success) {
      return errorState(
        "validation",
        values,
        VALIDATION_SUMMARY_NOTICE,
        parsed.success ? {} : fieldErrorsFromIssues(parsed.error.issues),
      );
    }

    const user = await requireUser();
    const claims = claimsForUser(user);
    // The client never supplies the organisation id; the slug is resolved
    // again under the caller's claims, and any active role may reply.
    const organization = await resolveOrganizationForClaims(
      claims,
      stringField(formData, "orgSlug"),
    );
    if (!organization || organization.membership.status !== "active") {
      throw new ForbiddenError();
    }
    isCustomer = organization.membership.role === "customer";

    posted = await createReply(
      claims,
      organization.organization.id,
      ticketId,
      parsed.data,
    );
  } catch (error) {
    if (error instanceof ValidationError) {
      return errorState("validation", values, VALIDATION_SUMMARY_NOTICE);
    }
    if (error instanceof VersionConflictError) {
      return errorState(
        "conflict",
        values,
        isCustomer
          ? "This request changed while you were working"
          : "This ticket changed while you were working",
        {},
        isCustomer ? CUSTOMER_CONFLICT_BODY : STAFF_CONFLICT_BODY,
      );
    }
    if (error instanceof ConflictError) {
      return errorState(
        "closed",
        values,
        isCustomer ? CUSTOMER_CLOSED_NOTICE : STAFF_CLOSED_NOTICE,
      );
    }
    if (error instanceof RateLimitError) {
      return errorState(
        "rate-limit",
        values,
        `You've reached the reply limit. Try again in ${formatRetryAfterMinutes(error.retryAfterSeconds)}.`,
      );
    }
    if (error instanceof UnauthenticatedError) {
      return errorState("unauthenticated", values, SESSION_EXPIRED_NOTICE);
    }
    if (error instanceof ForbiddenError) {
      return errorState(
        "forbidden",
        values,
        sendFailureNotice(values.visibility),
      );
    }
    if (error instanceof NotFoundError) {
      return errorState(
        "unknown",
        values,
        sendFailureNotice(values.visibility),
      );
    }

    return errorState("unknown", values, sendFailureNotice(values.visibility));
  }

  revalidatePath(TICKET_DETAIL_PATH, "page");
  return {
    status: "sent",
    messageId: posted.message.id,
    visibility: posted.message.visibility,
    reopened: posted.reopened,
  };
}
