import "server-only";
import { sql } from "drizzle-orm";
import { UnauthenticatedError } from "@/lib/observability/errors";
import type { DbTransaction } from "./with-user-transaction";

export async function currentUserId(tx: DbTransaction): Promise<string> {
  const rows = await tx.execute<{ id: string | null }>(
    sql`select private.current_user_id()::text as id`,
    "objects",
  );
  const id = rows[0]?.id;
  if (!id) {
    throw new UnauthenticatedError();
  }
  return id;
}

export async function lockActorProfile(
  tx: DbTransaction,
  userId: string,
): Promise<void> {
  // Lock order: actor profile first, then membership -> ticket -> counter
  // (invitation rows after the actor profile).
  await tx.execute(
    sql`select 1 from public.profiles p
         where p.id = ${userId}::uuid
         for update`,
  );
}
