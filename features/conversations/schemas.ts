import { z } from "zod";
import { ATTACHMENT_MAX_FILES_PER_MESSAGE } from "../attachments/schemas";

export type ReplyVisibility = "public" | "internal";

export type ReplyInput = {
  body: string;
  visibility: ReplyVisibility;
  idempotencyKey: string;
  version: number;
  attachmentIds?: string[];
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
  attachmentIds: z
    .array(z.uuid())
    .max(ATTACHMENT_MAX_FILES_PER_MESSAGE)
    .optional(),
});
