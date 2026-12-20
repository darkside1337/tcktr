import { describe, expect, it } from "vitest";

import {
  AttachmentRejectedError,
  ConflictError,
  ForbiddenError,
  IneligibleAssigneeError,
  InvalidTicketChangeError,
  NotFoundError,
  OrganizationChangedError,
  ProfileDeletedError,
  QuotaExceededError,
  RateLimitError,
  UnauthenticatedError,
  ValidationError,
  VersionConflictError,
  isCodedError,
} from "@/lib/observability/errors";

describe("error taxonomy codes", () => {
  it("accepts the options form and keeps the English diagnostic default", () => {
    const error = new ValidationError({
      code: "display_name_required",
      params: { field: "displayName" },
    });

    expect(error.name).toBe("ValidationError");
    expect(error.message).toBe("Invalid input");
    expect(error.code).toBe("display_name_required");
    expect(error.params).toEqual({ field: "displayName" });
  });

  it("keeps the legacy string form compiling and behaving as before", () => {
    const error = new ValidationError("displayName");

    expect(error.message).toBe("displayName");
    expect(error.code).toBe("validation");
    expect(error.params).toEqual({});
  });

  it("keeps every default English message", () => {
    expect(new ValidationError().message).toBe("Invalid input");
    expect(new UnauthenticatedError().message).toBe("Authentication required");
    expect(new ForbiddenError().message).toBe("Forbidden");
    expect(new ProfileDeletedError().message).toBe("Profile deleted");
    expect(new NotFoundError().message).toBe("Not found");
    expect(new ConflictError().message).toBe("Conflict");
    expect(new IneligibleAssigneeError().message).toBe(
      "Assignee is not eligible",
    );
    expect(new QuotaExceededError().message).toBe("Quota exceeded");
    expect(new RateLimitError().message).toBe("Too many requests");
    expect(new VersionConflictError().message).toBe("Ticket version conflict");
    expect(new OrganizationChangedError().message).toBe("Organisation changed");
    expect(new InvalidTicketChangeError().message).toBe(
      "Ticket change is not allowed",
    );
    expect(new AttachmentRejectedError("size").message).toBe(
      "Attachment rejected",
    );
  });

  it("accepts an options object on subclasses without losing the hierarchy", () => {
    const deleted = new ProfileDeletedError({ code: "profile_deleted" });
    expect(deleted).toBeInstanceOf(ForbiddenError);
    expect(deleted.code).toBe("profile_deleted");

    const version = new VersionConflictError({ code: "version_conflict" });
    expect(version).toBeInstanceOf(ConflictError);
    expect(version.code).toBe("version_conflict");

    const changed = new OrganizationChangedError({
      code: "organization_changed",
    });
    expect(changed).toBeInstanceOf(ConflictError);
    expect(changed.code).toBe("organization_changed");

    const attachment = new AttachmentRejectedError("signature", {
      code: "attachment_signature",
      params: { filename: "a.png" },
    });
    expect(attachment).toBeInstanceOf(ValidationError);
    expect(attachment.code).toBe("attachment_signature");
    expect(attachment.params).toEqual({
      filename: "a.png",
      reason: "signature",
    });
  });

  it("keeps the legacy attachment reason and custom message", () => {
    const error = new AttachmentRejectedError("size", "Too big");
    expect(error.reason).toBe("size");
    expect(error.message).toBe("Too big");
    expect(error.code).toBe("attachment_rejected");
    expect(error.params).toEqual({ reason: "size" });
  });

  it("keeps retryAfterSeconds on RateLimitError", () => {
    const error = new RateLimitError("Too many requests", 90);
    expect(error.retryAfterSeconds).toBe(90);
    expect(error.code).toBe("rate_limit");

    const coded = new RateLimitError({ code: "reply_rate_limit" }, 30);
    expect(coded.code).toBe("reply_rate_limit");
    expect(coded.retryAfterSeconds).toBe(30);
  });

  it("recognises coded errors structurally without reading message", () => {
    const error = new ConflictError({ code: "member_changed" });
    expect(isCodedError(error)).toBe(true);

    const withoutMessage = {
      code: "x",
      params: {},
      get message(): string {
        throw new Error("message must not be read");
      },
    };
    expect(isCodedError(withoutMessage)).toBe(true);

    expect(isCodedError(new Error("plain"))).toBe(false);
    expect(isCodedError(null)).toBe(false);
    expect(isCodedError("code")).toBe(false);
    expect(isCodedError({ code: 1, params: {} })).toBe(false);
  });
});
