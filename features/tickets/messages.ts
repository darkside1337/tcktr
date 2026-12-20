import type { MessageKey } from "@/lib/i18n/message-key";
import {
  resolveMessage,
  type MessageTranslator,
} from "@/lib/i18n/error-message";
import type { TicketFieldErrors } from "./schemas";

// Browser-safe error contract for tickets: stable codes in, English out. No
// server-only, database or next-intl server imports may reach this module.

export type TicketsValidationCode =
  | "subject_required"
  | "subject_too_long"
  | "description_required"
  | "description_too_long";

export type TicketNoticeCode =
  | "assignment_failed"
  | "unauthenticated"
  | "ineligible"
  | "assign_conflict"
  | "update_failed"
  | "status_failed"
  | "priority_failed"
  | "update_conflict";

export type TicketsErrorCode =
  | TicketsValidationCode
  | TicketNoticeCode
  | "invalid_ticket_id"
  | "validation"
  | "forbidden"
  | "not_found"
  | "rate_limit"
  | "conflict"
  | "assign_version_conflict"
  | "version_conflict"
  | "ineligible_assignee"
  | "invalid_ticket_change"
  | "attachment_rejected"
  | "create_failed";

// Exhaustive by annotation: a new code without a key (or a stale key) fails
// the type check. Every value must exist in messages/en.json.
export const TICKETS_MESSAGE_KEYS: Record<TicketsErrorCode, MessageKey> = {
  subject_required: "Tickets.Validation.subjectRequired",
  subject_too_long: "Tickets.Validation.subjectTooLong",
  description_required: "Tickets.Validation.descriptionRequired",
  description_too_long: "Tickets.Validation.descriptionTooLong",
  invalid_ticket_id: "Tickets.Validation.invalidTicketId",
  validation: "Tickets.Errors.validationSummary",
  unauthenticated: "Tickets.Errors.sessionExpired",
  forbidden: "Tickets.Errors.createFailure",
  not_found: "Tickets.Errors.createFailure",
  rate_limit: "Tickets.Errors.rateLimit",
  conflict: "Tickets.Errors.versionConflict",
  assign_version_conflict: "Tickets.Errors.versionConflict",
  version_conflict: "Tickets.Errors.versionConflict",
  ineligible_assignee: "Tickets.Errors.ineligibleTitle",
  invalid_ticket_change: "Tickets.Errors.updateFailedTitle",
  attachment_rejected: "Tickets.Errors.validationSummary",
  create_failed: "Tickets.Errors.createFailure",
  assignment_failed: "Tickets.Errors.assigneeFailedTitle",
  ineligible: "Tickets.Errors.ineligibleTitle",
  assign_conflict: "Tickets.Errors.conflictTitle",
  update_failed: "Tickets.Errors.updateFailedTitle",
  status_failed: "Tickets.Errors.statusFailedTitle",
  priority_failed: "Tickets.Errors.priorityFailedTitle",
  update_conflict: "Tickets.Errors.conflictTitle",
};

export function validationCode(
  code: TicketsValidationCode,
): TicketsValidationCode {
  return code;
}

export type TicketFieldErrorCodes = {
  subject?: TicketsValidationCode;
  description?: TicketsValidationCode;
};

// Field mapping stays in codes: no message text is read or produced here.
export function fieldErrorCodesFromIssues(
  issues: { path: PropertyKey[]; code: string }[],
): TicketFieldErrorCodes {
  const errors: TicketFieldErrorCodes = {};

  for (const issue of issues) {
    const field = issue.path[0];
    if (field === "subject" && !errors.subject) {
      errors.subject =
        issue.code === "too_big" ? "subject_too_long" : "subject_required";
    }
    if (field === "description" && !errors.description) {
      errors.description =
        issue.code === "too_big"
          ? "description_too_long"
          : "description_required";
    }
  }

  return errors;
}

export function resolveFieldErrors(
  t: MessageTranslator,
  codes: TicketFieldErrorCodes,
): TicketFieldErrors {
  const errors: TicketFieldErrors = {};

  if (codes.subject) {
    errors.subject = resolveMessage(t, TICKETS_MESSAGE_KEYS, codes.subject);
  }
  if (codes.description) {
    errors.description = resolveMessage(
      t,
      TICKETS_MESSAGE_KEYS,
      codes.description,
    );
  }

  return errors;
}

export type TicketNoticeKey = {
  titleKey: MessageKey;
  bodyKey?: MessageKey;
  action?: "review-latest" | "sign-in";
};

export type ResolvedTicketNotice = {
  title: string;
  body: string;
  action?: "review-latest" | "sign-in";
};

export const TICKET_NOTICE_KEYS = {
  assignment_failed: {
    titleKey: "Tickets.Errors.assigneeFailedTitle",
    bodyKey: "Tickets.Errors.nothingChangedBody",
  },
  unauthenticated: {
    titleKey: "Tickets.Errors.sessionExpired",
    action: "sign-in",
  },
  ineligible: {
    titleKey: "Tickets.Errors.ineligibleTitle",
    bodyKey: "Tickets.Errors.ineligibleBody",
  },
  assign_conflict: {
    titleKey: "Tickets.Errors.conflictTitle",
    bodyKey: "Tickets.Errors.conflictAssigneeBody",
    action: "review-latest",
  },
  update_failed: {
    titleKey: "Tickets.Errors.updateFailedTitle",
    bodyKey: "Tickets.Errors.nothingChangedBody",
  },
  status_failed: {
    titleKey: "Tickets.Errors.statusFailedTitle",
    bodyKey: "Tickets.Errors.nothingChangedBody",
  },
  priority_failed: {
    titleKey: "Tickets.Errors.priorityFailedTitle",
    bodyKey: "Tickets.Errors.nothingChangedBody",
  },
  update_conflict: {
    titleKey: "Tickets.Errors.conflictTitle",
    bodyKey: "Tickets.Errors.conflictUpdateBody",
    action: "review-latest",
  },
} as const satisfies Record<TicketNoticeCode, TicketNoticeKey>;

export function resolveTicketNotice(
  t: MessageTranslator,
  code: TicketNoticeCode,
): ResolvedTicketNotice {
  const entry: TicketNoticeKey = TICKET_NOTICE_KEYS[code];
  const notice: ResolvedTicketNotice = {
    title: t(entry.titleKey),
    body: entry.bodyKey ? t(entry.bodyKey) : "",
  };
  if (entry.action) {
    notice.action = entry.action;
  }
  return notice;
}
