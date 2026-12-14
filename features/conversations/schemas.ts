import { z } from "zod";

export type ReplyVisibility = "public" | "internal";

export type ReplyInput = {
  body: string;
  visibility: ReplyVisibility;
  idempotencyKey: string;
  version: number;
};

export type ReplyFieldErrors = { body?: string };

export const REPLY_BODY_MAX = 10_000;

// P-10/P-11 input. Trimming happens before the length checks; the Copy
// contract owns both messages.
export const replyInputSchema: z.ZodType<ReplyInput> = z.object({
  body: z
    .string()
    .trim()
    .min(1, "Enter a reply.")
    .max(REPLY_BODY_MAX, "Keep the reply to 10,000 characters or fewer."),
  visibility: z.enum(["public", "internal"]),
  idempotencyKey: z.uuid(),
  version: z.coerce.number().int().min(1),
});
