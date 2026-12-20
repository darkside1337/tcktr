import {
  resolveMessage,
  type MessageTranslator,
} from "@/lib/i18n/error-message";
import type { MessageKey } from "@/lib/i18n/message-key";
import type { ErrorParams } from "@/lib/observability/errors";

// Browser-safe error contract for conversations. Codes are stable; English is
// only ever produced by resolving CONVERSATIONS_MESSAGE_KEYS through a
// translator. No server-only, database or next-intl server imports here.

export type ConversationsValidationCode = "body_required" | "body_too_long";

export type ConversationsErrorCode =
  | ConversationsValidationCode
  | "invalid_reply"
  | "ticket_closed"
  | "validation_summary"
  | "session_expired"
  | "public_send_failure"
  | "internal_send_failure"
  | "customer_closed"
  | "staff_closed"
  | "staff_conflict_title"
  | "customer_conflict_title"
  | "staff_conflict_body"
  | "customer_conflict_body"
  | "rate_limit"
  | "thread_validation"
  | "thread_forbidden"
  | "thread_failure";

export const CONVERSATIONS_MESSAGE_KEYS: Record<
  ConversationsErrorCode,
  MessageKey
> = {
  body_required: "Conversations.Validation.bodyRequired",
  body_too_long: "Conversations.Validation.bodyTooLong",
  invalid_reply: "Conversations.Validation.invalidReply",
  ticket_closed: "Conversations.Errors.ticketClosed",
  validation_summary: "Conversations.Errors.validationSummary",
  session_expired: "Conversations.Errors.sessionExpired",
  public_send_failure: "Conversations.Errors.publicSendFailure",
  internal_send_failure: "Conversations.Errors.internalSendFailure",
  customer_closed: "Conversations.Errors.customerClosed",
  staff_closed: "Conversations.Errors.staffClosed",
  staff_conflict_title: "Conversations.Errors.staffConflictTitle",
  customer_conflict_title: "Conversations.Errors.customerConflictTitle",
  staff_conflict_body: "Conversations.Errors.staffConflictBody",
  customer_conflict_body: "Conversations.Errors.customerConflictBody",
  rate_limit: "Conversations.Errors.rateLimit",
  thread_validation: "Conversations.Errors.threadValidation",
  thread_forbidden: "Conversations.Errors.threadForbidden",
  thread_failure: "Conversations.Errors.threadFailure",
};

export function conversationMessage(
  t: MessageTranslator,
  code: ConversationsErrorCode,
  params?: ErrorParams,
): string {
  return resolveMessage(t, CONVERSATIONS_MESSAGE_KEYS, code, params);
}

const VALIDATION_CODES: readonly ConversationsValidationCode[] = [
  "body_required",
  "body_too_long",
];

// Used as the Zod issue message so schemas carry a stable code, never English.
export function validationCode(
  code: ConversationsValidationCode,
): ConversationsValidationCode {
  return code;
}

export function isConversationsValidationCode(
  value: string,
): value is ConversationsValidationCode {
  return (VALIDATION_CODES as readonly string[]).includes(value);
}

export type ConversationsFieldErrorCodes = {
  body?: ConversationsValidationCode;
};

export function fieldErrorCodesFromIssues(
  issues: { path: PropertyKey[]; message: string }[],
): ConversationsFieldErrorCodes {
  const errors: ConversationsFieldErrorCodes = {};

  for (const issue of issues) {
    if (
      issue.path[0] === "body" &&
      !errors.body &&
      isConversationsValidationCode(issue.message)
    ) {
      errors.body = issue.message;
    }
  }

  return errors;
}

// Mutation-side fallback: the first body issue keeps its stable code, anything
// else falls back to the catalog's "Invalid reply" key.
export function replyValidationCode(
  issues: { path: PropertyKey[]; message: string }[],
): ConversationsValidationCode | "invalid_reply" {
  for (const issue of issues) {
    if (
      issue.path[0] === "body" &&
      isConversationsValidationCode(issue.message)
    ) {
      return issue.message;
    }
  }
  return "invalid_reply";
}

export function resolveFieldErrors(
  t: MessageTranslator,
  codes: ConversationsFieldErrorCodes,
): { body?: string } {
  return codes.body ? { body: t(CONVERSATIONS_MESSAGE_KEYS[codes.body]) } : {};
}
