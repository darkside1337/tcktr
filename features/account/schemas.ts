import { z } from "zod";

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
    .min(1, "Enter a display name")
    .max(
      DISPLAY_NAME_MAX_LENGTH,
      `Keep the display name to ${DISPLAY_NAME_MAX_LENGTH} characters or fewer.`,
    ),
});
export type UpdateProfileInput = z.infer<typeof updateProfileInputSchema>;

export const deleteAccountInputSchema = z.object({
  confirmation: z
    .string()
    .min(1, "Type your email address to confirm.")
    .max(320),
});
export type DeleteAccountInput = z.infer<typeof deleteAccountInputSchema>;
