import { describe, expect, it } from "vitest";
import { createTestTranslator } from "@/tests/support/i18n";
import {
  CONVERSATIONS_MESSAGE_KEYS,
  conversationMessage,
  fieldErrorCodesFromIssues,
  replyValidationCode,
  resolveFieldErrors,
  type ConversationsErrorCode,
} from "@/features/conversations/messages";
import { replyInputSchema } from "@/features/conversations/schemas";
import { errorCodeOrFallback } from "@/lib/i18n/error-message";
import { ConflictError, ValidationError } from "@/lib/observability/errors";

const t = createTestTranslator("en-GB");
const CODES = Object.keys(
  CONVERSATIONS_MESSAGE_KEYS,
) as ConversationsErrorCode[];

const validReply = {
  body: "Thanks, we are looking into it.",
  visibility: "public" as const,
  idempotencyKey: "a1400000-0000-4000-8000-000000000001",
  version: 1,
};

describe("conversations error contract", () => {
  it("resolves every mapped code to non-empty English", () => {
    expect(CODES.length).toBeGreaterThan(0);
    for (const code of CODES) {
      const message = conversationMessage(t, code, { minutes: 1 });
      expect(message, code).toBeTruthy();
      expect(message, code).not.toBe(code);
    }
  });

  it("pins the action-facing English and ICU rate-limit plural", () => {
    expect(conversationMessage(t, "validation_summary")).toBe(
      "Check your reply and try again.",
    );
    expect(conversationMessage(t, "session_expired")).toBe(
      "Your session has expired. Sign in again and try again.",
    );
    expect(conversationMessage(t, "customer_closed")).toBe(
      "This request is closed. Staff can reopen it.",
    );
    expect(conversationMessage(t, "staff_closed")).toBe(
      "This ticket is closed. Reopen it to reply.",
    );
    expect(conversationMessage(t, "ticket_closed")).toBe("Ticket is closed");
    expect(conversationMessage(t, "rate_limit", { minutes: 1 })).toBe(
      "You've reached the reply limit. Try again in 1 minute.",
    );
    expect(conversationMessage(t, "rate_limit", { minutes: 3 })).toBe(
      "You've reached the reply limit. Try again in 3 minutes.",
    );
  });

  it("maps schema issues to stable codes without message text", () => {
    const required = replyInputSchema.safeParse({
      ...validReply,
      body: "   ",
    });
    expect(required.success).toBe(false);
    if (required.success) {
      throw new Error("expected the empty reply to fail");
    }
    expect(required.error.issues.map((issue) => issue.message)).toContain(
      "body_required",
    );
    const requiredCodes = fieldErrorCodesFromIssues(required.error.issues);
    expect(requiredCodes).toEqual({ body: "body_required" });
    expect(JSON.stringify(requiredCodes)).not.toContain("Enter a reply");
    expect(replyValidationCode(required.error.issues)).toBe("body_required");

    const oversized = replyInputSchema.safeParse({
      ...validReply,
      body: "a".repeat(10_001),
    });
    expect(oversized.success).toBe(false);
    if (oversized.success) {
      throw new Error("expected the oversized reply to fail");
    }
    const oversizedCodes = fieldErrorCodesFromIssues(oversized.error.issues);
    expect(oversizedCodes).toEqual({ body: "body_too_long" });
    expect(JSON.stringify(oversizedCodes)).not.toContain("10,000");
    expect(replyValidationCode(oversized.error.issues)).toBe("body_too_long");

    const malformed = replyInputSchema.safeParse({
      ...validReply,
      visibility: "friends",
    });
    expect(malformed.success).toBe(false);
    if (malformed.success) {
      throw new Error("expected the malformed visibility to fail");
    }
    expect(fieldErrorCodesFromIssues(malformed.error.issues)).toEqual({});
    expect(replyValidationCode(malformed.error.issues)).toBe("invalid_reply");
  });

  it("resolves field codes to the exact English", () => {
    expect(resolveFieldErrors(t, { body: "body_required" })).toEqual({
      body: "Enter a reply.",
    });
    expect(resolveFieldErrors(t, { body: "body_too_long" })).toEqual({
      body: "Keep the reply to 10,000 characters or fewer.",
    });
    expect(resolveFieldErrors(t, {})).toEqual({});
  });

  it("resolves coded errors without reading their English message", () => {
    const closed = new ConflictError({ code: "ticket_closed" });
    expect(
      errorCodeOrFallback(
        closed,
        CONVERSATIONS_MESSAGE_KEYS,
        "customer_closed",
      ),
    ).toBe("ticket_closed");

    const invalid = new ValidationError({ code: "invalid_reply" });
    expect(
      errorCodeOrFallback(
        invalid,
        CONVERSATIONS_MESSAGE_KEYS,
        "validation_summary",
      ),
    ).toBe("invalid_reply");

    // A legacy string constructor keeps the class default code; its English
    // message is never treated as a code.
    const legacy = new ConflictError("Ticket is closed");
    expect(
      errorCodeOrFallback(
        legacy,
        CONVERSATIONS_MESSAGE_KEYS,
        "customer_closed",
      ),
    ).toBe("customer_closed");
  });
});
