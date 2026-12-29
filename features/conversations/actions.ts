"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireUser } from "@/lib/auth/server";
import type { VerifiedClaims } from "@/lib/db/with-user-transaction";
import {
  ConflictError,
  ForbiddenError,
  NotFoundError,
  RateLimitError,
  UnauthenticatedError,
  ValidationError,
  VersionConflictError,
  isCodedError,
} from "@/lib/observability/errors";
import { logError } from "@/lib/observability/logger";
import { retryAfterMinutes } from "@/lib/rate-limit";
import type { MessageTranslator } from "@/lib/i18n/error-message";
import { getActionTranslator } from "@/lib/i18n/server";
import { resolveOrganizationForClaims } from "@/lib/tenant/resolve-organization";
import { createReply } from "./mutations";
import {
  conversationMessage,
  fieldErrorCodesFromIssues,
  resolveFieldErrors,
  type ConversationsErrorCode,
} from "./messages";
import {
  replyInputSchema,
  type ReplyFieldErrors,
  type ReplyVisibility,
} from "./schemas";

const TICKETS_PATH = "/o/[orgSlug]/tickets";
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
  t: MessageTranslator,
  issues: { path: PropertyKey[]; message: string }[],
): ReplyFieldErrors {
  return resolveFieldErrors(t, fieldErrorCodesFromIssues(issues));
}

function sendFailureCode(visibility: ReplyVisibility): ConversationsErrorCode {
  return visibility === "internal"
    ? "internal_send_failure"
    : "public_send_failure";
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
  const t = await getActionTranslator();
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
        conversationMessage(t, "validation_summary"),
        parsed.success ? {} : fieldErrorsFromIssues(t, parsed.error.issues),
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
      return errorState(
        "validation",
        values,
        conversationMessage(t, "validation_summary"),
      );
    }
    if (error instanceof VersionConflictError) {
      return errorState(
        "conflict",
        values,
        conversationMessage(
          t,
          isCustomer ? "customer_conflict_title" : "staff_conflict_title",
        ),
        {},
        conversationMessage(
          t,
          isCustomer ? "customer_conflict_body" : "staff_conflict_body",
        ),
      );
    }
    if (error instanceof ConflictError) {
      return errorState(
        "closed",
        values,
        conversationMessage(t, isCustomer ? "customer_closed" : "staff_closed"),
      );
    }
    if (error instanceof RateLimitError) {
      return errorState(
        "rate-limit",
        values,
        conversationMessage(t, "rate_limit", {
          minutes: retryAfterMinutes(error.retryAfterSeconds),
        }),
      );
    }
    if (error instanceof UnauthenticatedError) {
      return errorState(
        "unauthenticated",
        values,
        conversationMessage(t, "session_expired"),
      );
    }
    if (error instanceof ForbiddenError) {
      return errorState(
        "forbidden",
        values,
        conversationMessage(t, sendFailureCode(values.visibility)),
      );
    }
    if (error instanceof NotFoundError) {
      return errorState(
        "unknown",
        values,
        conversationMessage(t, sendFailureCode(values.visibility)),
      );
    }

    if (!isCodedError(error)) {
      await logError("action.conversations.reply.failed", error, {
        action: "replyAction",
      });
    }
    return errorState(
      "unknown",
      values,
      conversationMessage(t, sendFailureCode(values.visibility)),
    );
  }

  revalidatePath(TICKET_DETAIL_PATH, "page");
  revalidatePath(TICKETS_PATH, "page");
  return {
    status: "sent",
    messageId: posted.message.id,
    visibility: posted.message.visibility,
    reopened: posted.reopened,
  };
}
