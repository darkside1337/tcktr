import "server-only";
import { sql } from "drizzle-orm";
import type { DbTransaction } from "@/lib/db/with-user-transaction";
import { RateLimitError } from "@/lib/observability/errors";

// Persistent per-user limiter. The caller is resolved inside the SQL definer,
// so there is no user-id argument and no caller can name another user's bucket.
//
// Rate-limit policy: slots are transaction-scoped.
//
// consumeRateLimit claims a slot through the SECURITY DEFINER helper inside the
// caller's transaction (withUserTransaction), never on a connection of its own.
// The counter increment therefore commits only together with the write it
// guards. Any failure after the claim -- validation, attachment binding, a
// version conflict, or the RateLimitError itself -- rolls the transaction back
// and returns the slot, so a failed attempt does not burn quota. A successful
// commit consumes exactly one slot, and concurrent transactions serialize on
// the counter row instead of both slipping under the limit.
export type RateLimitPolicy = {
  bucket: string;
  limit: number;
  windowSeconds: number;
};

export const TICKET_CREATE_RATE_LIMIT: RateLimitPolicy = {
  bucket: "ticket.create",
  limit: 10,
  windowSeconds: 3600,
};

export const INVITATION_CREATE_RATE_LIMIT: RateLimitPolicy = {
  bucket: "invitation.create",
  limit: 20,
  windowSeconds: 3600,
};

export const MESSAGE_CREATE_RATE_LIMIT: RateLimitPolicy = {
  bucket: "message.create",
  limit: 30,
  windowSeconds: 3600,
};

export async function consumeRateLimit(
  tx: DbTransaction,
  policy: RateLimitPolicy,
): Promise<void> {
  const rows = await tx.execute<{ retry_after_seconds: number }>(
    sql`select private.consume_rate_limit(
          ${policy.bucket}, ${policy.limit}, ${policy.windowSeconds}
        )::integer as retry_after_seconds`,
    "objects",
  );

  const retryAfterSeconds = Number(rows[0]?.retry_after_seconds ?? 0);
  if (retryAfterSeconds > 0) {
    throw new RateLimitError("Too many requests", retryAfterSeconds);
  }
}

export function formatRetryAfterMinutes(retryAfterSeconds: number): string {
  const minutes = Math.max(1, Math.ceil(retryAfterSeconds / 60));
  return `${minutes} ${minutes === 1 ? "minute" : "minutes"}`;
}
