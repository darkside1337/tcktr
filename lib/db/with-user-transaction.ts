import "server-only";
import { sql, type EmptyRelations } from "drizzle-orm";
import type { PgAsyncTransaction } from "drizzle-orm/pg-core";
import type {
  NodePgDatabase,
  NodePgQueryResultHKT,
} from "drizzle-orm/node-postgres";
import { getDb } from "./client";
import { getWorkerDatabaseRequest, isWorkersRuntime } from "./request-client";
import {
  DATABASE_IDLE_IN_TRANSACTION_TIMEOUT_MS,
  DATABASE_STATEMENT_TIMEOUT_MS,
} from "./timeouts";

export type VerifiedClaims = {
  sub: string;
  claims: Record<string, unknown>;
};

export type DbTransaction = PgAsyncTransaction<
  NodePgQueryResultHKT,
  EmptyRelations
>;

function runTransaction<T>(
  db: NodePgDatabase,
  claimsJson: string,
  sub: string,
  fn: (tx: DbTransaction) => Promise<T>,
): Promise<T> {
  return db.transaction(async (tx) => {
    await tx.execute(
      sql`select set_config('role', 'tcktr_app', true),
                 set_config('request.jwt.claims', ${claimsJson}, true),
                 set_config('request.jwt.claim.sub', ${sub}, true),
                 set_config('statement_timeout', ${String(DATABASE_STATEMENT_TIMEOUT_MS)}, true),
                 set_config('idle_in_transaction_session_timeout', ${String(DATABASE_IDLE_IN_TRANSACTION_TIMEOUT_MS)}, true)`,
    );
    return fn(tx);
  });
}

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

  const workerRequest = getWorkerDatabaseRequest();
  if (workerRequest) {
    return workerRequest.runTransaction((db) =>
      runTransaction(db, claimsJson, sub, fn),
    );
  }
  if (isWorkersRuntime()) {
    throw new Error(
      "Request-path database access under Cloudflare Workers requires withWorkerDatabaseRequest; no Node pool fallback is available",
    );
  }
  return runTransaction(getDb(), claimsJson, sub, fn);
}
