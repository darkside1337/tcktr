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
    expect(
      showReplyAttachmentSessionNotice({ status: "idle" }, true, false),
    ).toBe(true);
    expect(showReplyAttachmentSessionNotice(errorState, true, false)).toBe(
      true,
    );
  });

  it("suppresses the session-expired notice on the first sent render before handled", () => {
    expect(showReplyAttachmentSessionNotice(sentState, true, false)).toBe(
      false,
    );
  });

  it("shows a new session-expired notice after the sent state was handled", () => {
    expect(showReplyAttachmentSessionNotice(sentState, true, true)).toBe(true);
  });

  it("shows nothing when the session is not expired", () => {
    expect(
      showReplyAttachmentSessionNotice({ status: "idle" }, false, false),
    ).toBe(false);
    expect(showReplyAttachmentSessionNotice(sentState, false, false)).toBe(
      false,
    );
    expect(showReplyAttachmentSessionNotice(sentState, false, true)).toBe(
      false,
    );
  });
});
