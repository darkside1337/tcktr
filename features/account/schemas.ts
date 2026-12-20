import { z } from "zod";
import { validationCode } from "./messages";

export const DISPLAY_NAME_MAX_LENGTH = 100;
export const AVATAR_MAX_BYTES = 2 * 1024 * 1024;
export const AVATAR_MIME_TYPES = [
  "image/png",
  "image/jpeg",
  "image/webp",
] as const;
export type AvatarMimeType = (typeof AVATAR_MIME_TYPES)[number];

export const updateProfileInputSchema = z.object({
  displayName: z
    .string()
    .trim()
    .min(1, validationCode("display_name_required"))
    .max(DISPLAY_NAME_MAX_LENGTH, validationCode("display_name_too_long")),
});
export type UpdateProfileInput = z.infer<typeof updateProfileInputSchema>;

export const deleteAccountInputSchema = z.object({
  confirmation: z
    .string()
    .min(1, validationCode("confirmation_required"))
    .max(320, validationCode("confirmation_too_long")),
});
export type DeleteAccountInput = z.infer<typeof deleteAccountInputSchema>;
