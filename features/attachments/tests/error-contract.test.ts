import { describe, expect, it } from "vitest";
import { AttachmentRejectedError } from "@/lib/observability/errors";
import {
  ATTACHMENT_MESSAGE_KEYS,
  ATTACHMENT_REJECTION_CODES,
  ATTACHMENT_VALIDATION_MESSAGE_KEYS,
  attachmentMessage,
  attachmentRejectionCode,
  attachmentValidationMessage,
  type AttachmentErrorCode,
} from "@/features/attachments/messages";
import { createTestTranslator } from "@/tests/support/i18n";

const t = createTestTranslator("en-GB");

describe("attachments message contract", () => {
  it("resolves every error code to non-empty English", () => {
    for (const code of Object.keys(
      ATTACHMENT_MESSAGE_KEYS,
    ) as AttachmentErrorCode[]) {
      const params = code === "dropped" ? { count: 2 } : undefined;
      const text = attachmentMessage(t, code, params);
      expect(text.length, code).toBeGreaterThan(0);
    }
  });

  it("keeps the exact current English for the attachment notices", () => {
    expect(attachmentMessage(t, "session_expired")).toBe(
      "Your session has expired. Sign in again and try again.",
    );
    expect(attachmentMessage(t, "file_type")).toBe(
      "This file type is not supported. Use PNG, JPEG, WebP, GIF, PDF, TXT, CSV or MD.",
    );
    expect(attachmentMessage(t, "file_size")).toBe(
      "Each file must be 10 MB or smaller.",
    );
    expect(attachmentMessage(t, "too_many")).toBe(
      "You can add up to 5 files per message.",
    );
    expect(attachmentMessage(t, "total_size")).toBe(
      "Files on one message can total 25 MB at most.",
    );
    expect(attachmentMessage(t, "signature_mismatch")).toBe(
      "This file's contents do not match its type.",
    );
    expect(attachmentMessage(t, "quota")).toBe(
      "The organisation has reached its 500 MB storage limit. You can send without this file.",
    );
    expect(attachmentMessage(t, "upload_failed")).toBe(
      "The file could not be uploaded. Try again.",
    );
    expect(attachmentMessage(t, "remove_failed")).toBe(
      "The file could not be removed. Try again.",
    );
    expect(attachmentMessage(t, "remove_conflict")).toBe(
      "This file was already sent and can no longer be removed.",
    );
    expect(attachmentMessage(t, "dropped", { count: 1 })).toBe(
      "1 attachment expired and was removed, please re-add it.",
    );
    expect(attachmentMessage(t, "dropped", { count: 3 })).toBe(
      "3 attachments expired and were removed, please re-add them.",
    );
  });

  it("maps each rejection reason to its catalog code", () => {
    expect(ATTACHMENT_REJECTION_CODES).toEqual({
      type: "file_type",
      size: "file_size",
      "too-many": "too_many",
      "total-size": "total_size",
      signature: "signature_mismatch",
    });
    expect(attachmentRejectionCode("too-many")).toBe("too_many");
  });

  it("resolves validation codes separately from error codes", () => {
    expect(Object.keys(ATTACHMENT_VALIDATION_MESSAGE_KEYS)).toEqual([
      "invalid_input",
    ]);
    expect(attachmentValidationMessage(t, "invalid_input")).toBe(
      "Invalid attachment input",
    );
  });

  it("keeps AttachmentRejectedError reason, code and params", () => {
    const error = new AttachmentRejectedError("signature", {
      code: "not_ready_to_bind",
    });
    expect(error.reason).toBe("signature");
    expect(error.code).toBe("not_ready_to_bind");
    expect(error.params).toEqual({ reason: "signature" });

    const plain = new AttachmentRejectedError("too-many");
    expect(plain.code).toBe("attachment_rejected");
    expect(plain.params).toEqual({ reason: "too-many" });
  });
});
