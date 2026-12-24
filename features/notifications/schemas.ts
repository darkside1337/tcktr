import { z } from "zod";

// Browser-safe: no server-only, database or Node imports. The panel, the
// actions and the read Route Handler share these parsers.

// One newest page for the bell; the read Route Handler defaults to it when a
// caller omits `limit`. The schema caps `limit` at 100 so a caller cannot
// materialize their entire history in one response.
export const NOTIFICATIONS_PAGE_SIZE = 30;

// Keyset cursor: the last row already rendered, so a page boundary never
// skips a row that shares its created_at. `createdAt` must be the exact
// timestamp (NotificationDto.cursorCreatedAt), not the millisecond display ISO.
export const notificationCursorSchema = z.object({
  createdAt: z.iso.datetime(),
  id: z.guid(),
});

export type NotificationCursor = z.infer<typeof notificationCursorSchema>;

export const listNotificationsInputSchema = z.object({
  limit: z.number().int().positive().max(100),
  before: notificationCursorSchema.optional(),
});

export type ListNotificationsInput = z.infer<
  typeof listNotificationsInputSchema
>;

export const notificationIdSchema = z.guid();
