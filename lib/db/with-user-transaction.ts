import "server-only";
import { sql, type EmptyRelations } from "drizzle-orm";
import type { PgAsyncTransaction } from "drizzle-orm/pg-core";
import type { NodePgQueryResultHKT } from "drizzle-orm/node-postgres";
import { getDb } from "./client";

export type VerifiedClaims = {
  sub: string;
  claims: Record<string, unknown>;
};

export type DbTransaction = PgAsyncTransaction<
  NodePgQueryResultHKT,
  EmptyRelations
>;

// Transaction-local role and claim settings only: the pooled connection must
// return to the restricted login role when the transaction ends.
export async function withUserTransaction<T>(
  verifiedClaims: VerifiedClaims | null,
  fn: (tx: DbTransaction) => Promise<T>,
): Promise<T> {
  const claimsJson = verifiedClaims
    ? JSON.stringify(verifiedClaims.claims)
    : "{}";
  const sub = verifiedClaims?.sub ?? "";

  return getDb().transaction(async (tx) => {
    await tx.execute(sql`set local role tcktr_app`);
    await tx.execute(
      sql`select set_config('request.jwt.claims', ${claimsJson}, true)`,
    );
    await tx.execute(
      sql`select set_config('request.jwt.claim.sub', ${sub}, true)`,
    );
    return fn(tx);
  });
}
