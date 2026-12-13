"use server";

import type { ReplyFieldErrors, ReplyVisibility } from "./schemas";

export type ReplyActionState =
  | { status: "idle" }
  | {
      status: "error";
      code:
        | "validation"
        | "closed"
        | "forbidden"
        | "rate-limit"
        | "unauthenticated"
        | "unknown";
      notice: string;
      fieldErrors: ReplyFieldErrors;
      values: {
        body: string;
        visibility: ReplyVisibility;
        idempotencyKey: string;
      };
    }
  | {
      status: "sent";
      messageId: string;
      visibility: ReplyVisibility;
      reopened: boolean;
    };

export async function replyAction(
  _previous: ReplyActionState,
  formData: FormData,
): Promise<ReplyActionState> {
  return { status: "idle" };
}
