import { describe, expect, it } from "vitest";
import { showReplyAttachmentSessionNotice } from "@/features/conversations/components/reply-composer-live";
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

describe("reply composer attachment session notice", () => {
  it("shows the session-expired notice on idle and error states", () => {
    expect(showReplyAttachmentSessionNotice({ status: "idle" }, true)).toBe(
      true,
    );
    expect(showReplyAttachmentSessionNotice(errorState, true)).toBe(true);
  });

  it("suppresses the session-expired notice after a sent reply", () => {
    expect(showReplyAttachmentSessionNotice(sentState, true)).toBe(false);
  });

  it("shows nothing when the session is not expired", () => {
    expect(showReplyAttachmentSessionNotice({ status: "idle" }, false)).toBe(
      false,
    );
    expect(showReplyAttachmentSessionNotice(sentState, false)).toBe(false);
  });
});
