import { z } from "zod";
import { ATTACHMENT_MAX_FILES_PER_MESSAGE } from "@/features/attachments/schemas";
import { validationCode } from "./messages";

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

// The exact keyset position of a thread page. `createdAt` is the
// microsecond-precision timestamp text, not the millisecond display ISO.
export const messageCursorSchema = z.object({
  createdAt: z.iso.datetime(),
  id: z.guid(),
});

export type MessageCursor = z.infer<typeof messageCursorSchema>;

export const loadEarlierRepliesInputSchema = z.object({
  orgSlug: z.string().trim().min(1),
  ticketId: z.uuid(),
  cursor: z.string().min(1).max(512),
});

export type LoadEarlierRepliesInput = z.infer<
  typeof loadEarlierRepliesInputSchema
>;

// P-10/P-11 input. Trimming happens before the length checks; the message
// contract owns both issue codes.
export const replyInputSchema: z.ZodType<ReplyInput> = z.object({
  body: z
    .string()
    .trim()
    .min(1, validationCode("body_required"))
    .max(REPLY_BODY_MAX, validationCode("body_too_long")),
  visibility: z.enum(["public", "internal"]),
  idempotencyKey: z.uuid(),
  version: z.coerce.number().int().min(1),
  attachmentIds: z
    .array(z.uuid())
    .max(ATTACHMENT_MAX_FILES_PER_MESSAGE)
    .optional(),
});
