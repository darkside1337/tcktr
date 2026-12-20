// Typed application error taxonomy (SPEC §16). Callers map these to returned
// state; they are not a substitute for database-enforced authorization.
//
// Every error carries a stable `code` and ICU-ready `params` for the i18n error
// contract (D8). `message` stays an English diagnostic: it is never user copy.
// Constructors keep accepting the legacy string/default message forms so
// callers outside the i18n migration keep compiling unchanged.

export type ErrorParam = string | number;
export type ErrorParams = Record<string, ErrorParam>;

export type CodedErrorOptions = {
  code: string;
  params?: ErrorParams;
};

export type ErrorMessageInput = string | CodedErrorOptions;

export type CodedError = {
  readonly code: string;
  readonly params: ErrorParams;
};

type ResolvedErrorInput = {
  message: string;
  code: string;
  params: ErrorParams;
};

function resolveErrorInput(
  input: ErrorMessageInput | undefined,
  defaultMessage: string,
  defaultCode: string,
): ResolvedErrorInput {
  if (input === undefined) {
    return { message: defaultMessage, code: defaultCode, params: {} };
  }
  if (typeof input === "string") {
    return { message: input, code: defaultCode, params: {} };
  }
  return {
    message: defaultMessage,
    code: input.code,
    params: input.params ?? {},
  };
}

export function isCodedError(value: unknown): value is CodedError {
  if (typeof value !== "object" || value === null) {
    return false;
  }
  const candidate = value as { code?: unknown; params?: unknown };
  return (
    typeof candidate.code === "string" &&
    typeof candidate.params === "object" &&
    candidate.params !== null
  );
}

class CodedAppError extends Error {
  readonly code: string;
  readonly params: ErrorParams;

  constructor(
    input: ErrorMessageInput | undefined,
    defaultMessage: string,
    defaultCode: string,
  ) {
    const resolved = resolveErrorInput(input, defaultMessage, defaultCode);
    super(resolved.message);
    this.name = new.target.name;
    this.code = resolved.code;
    this.params = resolved.params;
  }
}

export class ValidationError extends CodedAppError {
  constructor(input?: ErrorMessageInput) {
    super(input, "Invalid input", "validation");
  }
}

export class UnauthenticatedError extends CodedAppError {
  constructor(input?: ErrorMessageInput) {
    super(input, "Authentication required", "unauthenticated");
  }
}

export class ForbiddenError extends CodedAppError {
  constructor(input?: ErrorMessageInput) {
    super(input, "Forbidden", "forbidden");
  }
}

// The profile is already anonymised (is_deleted), so the account may only
// finish deletion. A subclass of ForbiddenError so existing forbidden handling
// stays correct while actions can offer deleted-account copy.
export class ProfileDeletedError extends ForbiddenError {
  constructor(input?: ErrorMessageInput) {
    const resolved = resolveErrorInput(
      input,
      "Profile deleted",
      "profile_deleted",
    );
    super({ code: resolved.code, params: resolved.params });
    this.name = "ProfileDeletedError";
    this.message = resolved.message;
  }
}

export class NotFoundError extends CodedAppError {
  constructor(input?: ErrorMessageInput) {
    super(input, "Not found", "not_found");
  }
}

export class ConflictError extends CodedAppError {
  constructor(input?: ErrorMessageInput) {
    super(input, "Conflict", "conflict");
  }
}

export class IneligibleAssigneeError extends CodedAppError {
  constructor(input?: ErrorMessageInput) {
    super(input, "Assignee is not eligible", "ineligible_assignee");
  }
}

export class QuotaExceededError extends CodedAppError {
  constructor(input?: ErrorMessageInput) {
    super(input, "Quota exceeded", "quota_exceeded");
  }
}

export class RateLimitError extends CodedAppError {
  readonly retryAfterSeconds: number;

  constructor(input?: ErrorMessageInput, retryAfterSeconds = 0) {
    super(input, "Too many requests", "rate_limit");
    this.retryAfterSeconds = retryAfterSeconds;
  }
}

export class VersionConflictError extends ConflictError {
  constructor(input?: ErrorMessageInput) {
    const resolved = resolveErrorInput(
      input,
      "Ticket version conflict",
      "version_conflict",
    );
    super({ code: resolved.code, params: resolved.params });
    this.name = "VersionConflictError";
    this.message = resolved.message;
  }
}

export class OrganizationChangedError extends ConflictError {
  constructor(input?: ErrorMessageInput) {
    const resolved = resolveErrorInput(
      input,
      "Organisation changed",
      "organization_changed",
    );
    super({ code: resolved.code, params: resolved.params });
    this.name = "OrganizationChangedError";
    this.message = resolved.message;
  }
}

export class InvalidTicketChangeError extends CodedAppError {
  constructor(input?: ErrorMessageInput) {
    super(input, "Ticket change is not allowed", "invalid_ticket_change");
  }
}

export type AttachmentRejectionReason =
  "type" | "size" | "too-many" | "total-size" | "signature";

export class AttachmentRejectedError extends ValidationError {
  readonly reason: AttachmentRejectionReason;

  constructor(reason: AttachmentRejectionReason, input?: ErrorMessageInput) {
    const resolved = resolveErrorInput(
      input,
      "Attachment rejected",
      "attachment_rejected",
    );
    super({
      code: resolved.code,
      params: { ...resolved.params, reason },
    });
    this.name = "AttachmentRejectedError";
    this.reason = reason;
    this.message = resolved.message;
  }
}
