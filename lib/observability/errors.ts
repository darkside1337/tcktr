// Typed application error taxonomy (SPEC §16). Callers map these to returned
// state; they are not a substitute for database-enforced authorization.
export class ValidationError extends Error {
  constructor(message = "Invalid input") {
    super(message);
    this.name = "ValidationError";
  }
}

export class UnauthenticatedError extends Error {
  constructor(message = "Authentication required") {
    super(message);
    this.name = "UnauthenticatedError";
  }
}

export class ForbiddenError extends Error {
  constructor(message = "Forbidden") {
    super(message);
    this.name = "ForbiddenError";
  }
}

// The profile is already anonymised (is_deleted), so the account may only
// finish deletion. A subclass of ForbiddenError so existing forbidden handling
// stays correct while actions can offer deleted-account copy.
export class ProfileDeletedError extends ForbiddenError {
  constructor(message = "Profile deleted") {
    super(message);
    this.name = "ProfileDeletedError";
  }
}

export class NotFoundError extends Error {
  constructor(message = "Not found") {
    super(message);
    this.name = "NotFoundError";
  }
}

export class ConflictError extends Error {
  constructor(message = "Conflict") {
    super(message);
    this.name = "ConflictError";
  }
}

export class IneligibleAssigneeError extends Error {
  constructor(message = "Assignee is not eligible") {
    super(message);
    this.name = "IneligibleAssigneeError";
  }
}

export class QuotaExceededError extends Error {
  constructor(message = "Quota exceeded") {
    super(message);
    this.name = "QuotaExceededError";
  }
}

export class RateLimitError extends Error {
  readonly retryAfterSeconds: number;

  constructor(message = "Too many requests", retryAfterSeconds = 0) {
    super(message);
    this.name = "RateLimitError";
    this.retryAfterSeconds = retryAfterSeconds;
  }
}

export class VersionConflictError extends ConflictError {
  constructor(message = "Ticket version conflict") {
    super(message);
    this.name = "VersionConflictError";
  }
}

export class OrganizationChangedError extends ConflictError {
  constructor(message = "Organisation changed") {
    super(message);
    this.name = "OrganizationChangedError";
  }
}

export class InvalidTicketChangeError extends Error {
  constructor(message = "Ticket change is not allowed") {
    super(message);
    this.name = "InvalidTicketChangeError";
  }
}

export type AttachmentRejectionReason =
  "type" | "size" | "too-many" | "total-size" | "signature";

export class AttachmentRejectedError extends ValidationError {
  readonly reason: AttachmentRejectionReason;

  constructor(
    reason: AttachmentRejectionReason,
    message = "Attachment rejected",
  ) {
    super(message);
    this.name = "AttachmentRejectedError";
    this.reason = reason;
  }
}
