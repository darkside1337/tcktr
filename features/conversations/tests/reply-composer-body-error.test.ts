import { describe, expect, it } from "vitest";
import { bodyErrorForPanelVisibility } from "@/features/conversations/components/reply-composer";
import { replyBodyErrorVisibility } from "@/features/conversations/components/reply-composer-live";
import type { ReplyActionState } from "@/features/conversations/actions";

const errorState = (
  visibility: "public" | "internal",
): Extract<ReplyActionState, { status: "error" }> => ({
  status: "error",
  code: "validation",
  notice: "Message is required.",
  fieldErrors: { body: "Message is required." },
  values: { body: "", visibility, idempotencyKey: "key-1" },
});

describe("reply composer body error visibility", () => {
  it("scopes a body error to the submitted visibility panel", () => {
    const bodyError = "Message is required.";

    expect(bodyErrorForPanelVisibility(bodyError, "public", "public")).toBe(
      bodyError,
    );
    expect(
      bodyErrorForPanelVisibility(bodyError, "public", "internal"),
    ).toBeUndefined();
    expect(bodyErrorForPanelVisibility(bodyError, "internal", "internal")).toBe(
      bodyError,
    );
    expect(
      bodyErrorForPanelVisibility(bodyError, "internal", "public"),
    ).toBeUndefined();
  });

  it("returns no panel error when there is no body error", () => {
    expect(
      bodyErrorForPanelVisibility(undefined, "public", "public"),
    ).toBeUndefined();
  });

  it("reads the failed visibility from reply action error state", () => {
    expect(replyBodyErrorVisibility(errorState("public"))).toBe("public");
    expect(replyBodyErrorVisibility(errorState("internal"))).toBe("internal");
    expect(replyBodyErrorVisibility({ status: "idle" })).toBeUndefined();
    expect(
      replyBodyErrorVisibility({
        status: "sent",
        messageId: "m1",
        visibility: "public",
        reopened: false,
      }),
    ).toBeUndefined();
  });
});
