-- Supports private.expire_pending_attachments: stale pending rows are claimed
-- in (created_at, id) order, so the partial index serves both the filter and
-- the ORDER BY without touching non-pending rows.

CREATE INDEX "message_attachments_pending_expiry_idx" ON "message_attachments" ("created_at","id") WHERE "status" = 'pending';