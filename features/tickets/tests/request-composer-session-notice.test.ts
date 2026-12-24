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
    expect(
      showRequestAttachmentSessionNotice({ status: "idle" }, true, false),
    ).toBe(true);
    expect(showRequestAttachmentSessionNotice(errorState, true, false)).toBe(
      true,
    );
  });

  it("suppresses the session-expired notice on the first sent render before handled", () => {
    expect(showRequestAttachmentSessionNotice(sentState, true, false)).toBe(
      false,
    );
  });

  it("shows a new session-expired notice after the sent state was handled", () => {
    expect(showRequestAttachmentSessionNotice(sentState, true, true)).toBe(
      true,
    );
  });

  it("shows nothing when the session is not expired", () => {
    expect(
      showRequestAttachmentSessionNotice({ status: "idle" }, false, false),
    ).toBe(false);
    expect(showRequestAttachmentSessionNotice(sentState, false, false)).toBe(
      false,
    );
    expect(showRequestAttachmentSessionNotice(sentState, false, true)).toBe(
      false,
    );
  });
});
