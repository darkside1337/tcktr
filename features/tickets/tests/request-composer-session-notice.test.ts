import { describe, expect, it } from "vitest";
import { showRequestAttachmentSessionNotice } from "@/features/tickets/components/request-composer-live";
import type { ReplyActionState } from "@/features/conversations/actions";

const sentState: ReplyActionState = {
  status: "sent",
  messageId: "m1",
  visibility: "public",
  reopened: false,
};

const errorState: Extract<ReplyActionState, { status: "error" }> = {
  status: "error",
  code: "unknown",
  notice: "Something went wrong.",
  fieldErrors: {},
  values: { body: "hello", visibility: "public", idempotencyKey: "k1" },
};

describe("request composer attachment session notice", () => {
  it("shows the session-expired notice on idle and error states", () => {
    expect(showRequestAttachmentSessionNotice({ status: "idle" }, true)).toBe(
      true,
    );
    expect(showRequestAttachmentSessionNotice(errorState, true)).toBe(true);
  });

  it("suppresses the session-expired notice after a sent reply", () => {
    expect(showRequestAttachmentSessionNotice(sentState, true)).toBe(false);
  });

  it("shows nothing when the session is not expired", () => {
    expect(showRequestAttachmentSessionNotice({ status: "idle" }, false)).toBe(
      false,
    );
    expect(showRequestAttachmentSessionNotice(sentState, false)).toBe(false);
  });
});
