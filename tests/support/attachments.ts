import { randomUUID } from "node:crypto";
import pg from "pg";
import type { VerifiedClaims } from "../../lib/db/with-user-transaction";

// Shared S-08 attachment integration harness. Fixture defaults stay at call
// sites: insertPendingAttachment requires every field explicitly, and omits
// the created_at column only when createdAt is undefined (the DB default),
// matching the two forms the integration files already use. Cleanup helpers
// stay in ./cleanup; requiredEnv stays in ./env and is not re-exported here.

export type QueryExecutor = Pick<pg.Client, "query">;

export function makeRunId(): string {
  return randomUUID().replace(/-/g, "").slice(0, 10);
}

// The 10-byte PNG shared by the cleanup and RLS integration tests only;
// storage tests keep their own longer PNG fixture.
export const PNG_BYTES = new Uint8Array([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x01,
]);

export function claimsFor(sub: string): VerifiedClaims {
  return { sub, claims: { sub, role: "authenticated" } };
}

export async function setClaims(
  executor: QueryExecutor,
  sub: string,
): Promise<void> {
  await executor.query("select set_config('request.jwt.claims', $1, true)", [
    JSON.stringify(claimsFor(sub).claims),
  ]);
  await executor.query("select set_config('request.jwt.claim.sub', $1, true)", [
    sub,
  ]);
}

export async function quotaOf(
  executor: QueryExecutor,
  orgId: string,
): Promise<number> {
  const result = await executor.query<{ storage_used_bytes: string }>(
    "select storage_used_bytes from public.organizations where id = $1",
    [orgId],
  );
  return Number(result.rows[0].storage_used_bytes);
}

function walkCauseChain(
  error: unknown,
  pick: (current: object) => string | undefined,
): string | undefined {
  let current: unknown = error;
  for (let depth = 0; depth < 8 && current; depth += 1) {
    if (typeof current !== "object" || current === null) return undefined;
    const picked = pick(current);
    if (picked !== undefined) return picked;
    current = (current as { cause?: unknown }).cause;
  }
  return undefined;
}

export function sqlState(error: unknown): string | undefined {
  return walkCauseChain(error, (current) => {
    const code = (current as { code?: unknown }).code;
    return typeof code === "string" ? code : undefined;
  });
}

export function errorMessage(error: unknown): string {
  return (
    walkCauseChain(error, (current) => {
      if (current instanceof Error && current.message) {
        return current.message;
      }
      const message = (current as { message?: unknown }).message;
      return typeof message === "string" ? message : undefined;
    }) ?? ""
  );
}

export function errorConstraint(error: unknown): string | undefined {
  return walkCauseChain(error, (current) => {
    const constraint = (current as { constraint?: unknown }).constraint;
    return typeof constraint === "string" ? constraint : undefined;
  });
}

export async function failureOf(promise: Promise<unknown>): Promise<unknown> {
  try {
    await promise;
  } catch (error) {
    return error;
  }
  throw new Error("expected the operation to fail");
}

export type WaitForApplicationLockOptions = {
  maxAttempts?: number;
  pollIntervalMs?: number;
  sleep?: (ms: number) => Promise<void>;
};

// Polls pg_stat_activity for applicationName to block on a Lock, up to
// 100 attempts 20 ms apart by default. shouldStop is checked before each
// poll, so a caller that already settled its raced operation exits without
// polling. Throws when the budget is exhausted without observing a waiter
// and the operation was not already settled.
export async function waitForApplicationLock(
  monitor: QueryExecutor,
  applicationName: string,
  shouldStop?: () => boolean,
  options?: WaitForApplicationLockOptions,
): Promise<void> {
  const maxAttempts = options?.maxAttempts ?? 100;
  const pollIntervalMs = options?.pollIntervalMs ?? 20;
  const sleep =
    options?.sleep ??
    ((ms: number) => new Promise((resolve) => setTimeout(resolve, ms)));

  let observedLockWait = false;
  for (let attempt = 0; attempt < maxAttempts; attempt += 1) {
    if (shouldStop?.() ?? false) {
      return;
    }

    const waiting = await monitor.query<{ waiting: boolean }>(
      `select exists (
         select 1 from pg_stat_activity
          where application_name = $1
            and wait_event_type = 'Lock'
       ) as waiting`,
      [applicationName],
    );
    if (waiting.rows[0].waiting) {
      observedLockWait = true;
      return;
    }

    await sleep(pollIntervalMs);
  }

  if (!observedLockWait && !(shouldStop?.() ?? false)) {
    throw new Error(
      `Timed out after ${maxAttempts} attempts waiting for pg_stat_activity Lock wait (wait_event_type = 'Lock') on application_name ${applicationName}`,
    );
  }
}

export type InsertPendingAttachmentInput = {
  id: string;
  organizationId: string;
  uploadedBy: string;
  filename: string;
  contentType: string;
  sizeBytes: number;
  createdAt?: Date | string;
  // Called with the id (which is also the storage path) only after the
  // insert succeeds, e.g. to track paths for storage cleanup.
  onInserted?: (id: string) => void;
};

export async function insertPendingAttachment(
  executor: QueryExecutor,
  input: InsertPendingAttachmentInput,
): Promise<string> {
  if (input.createdAt === undefined) {
    await executor.query(
      `insert into public.message_attachments
         (id, organization_id, uploaded_by, storage_path, original_filename,
          content_type, size_bytes, status)
       values ($1, $2, $3, $4, $5, $6, $7, 'pending')`,
      [
        input.id,
        input.organizationId,
        input.uploadedBy,
        input.id,
        input.filename,
        input.contentType,
        input.sizeBytes,
      ],
    );
  } else {
    await executor.query(
      `insert into public.message_attachments
         (id, organization_id, uploaded_by, storage_path, original_filename,
          content_type, size_bytes, status, created_at)
       values ($1, $2, $3, $4, $5, $6, $7, 'pending', $8)`,
      [
        input.id,
        input.organizationId,
        input.uploadedBy,
        input.id,
        input.filename,
        input.contentType,
        input.sizeBytes,
        input.createdAt,
      ],
    );
  }
  input.onInserted?.(input.id);
  return input.id;
}

export type ConcurrentQuotaRaceInput = {
  connectionString: string;
  monitor: QueryExecutor;
  firstApplicationName: string;
  secondApplicationName: string;
  organizationId: string;
  // Same user is the JWT sub and the uploader on both connections.
  userId: string;
  firstFilename: string;
  secondFilename: string;
  contentType: string;
  sizeBytes: number;
};

// Runs the two-connection quota race: begin + app role + claims on each,
// first pending insert, then the second insert raced against the first
// commit. Resolves with the loser error (sqlState "53000" and the final
// quota stay assertions at call sites); throws like failureOf if the
// second insert unexpectedly succeeds. Presetting the organization quota
// also stays at the call site.
export async function runConcurrentQuotaRace(
  input: ConcurrentQuotaRaceInput,
): Promise<unknown> {
  const first = new pg.Client({
    connectionString: input.connectionString,
    application_name: input.firstApplicationName,
  });
  const second = new pg.Client({
    connectionString: input.connectionString,
    application_name: input.secondApplicationName,
  });
  await first.connect();
  await second.connect();
  try {
    await first.query("begin");
    await first.query("set local role tcktr_app");
    await setClaims(first, input.userId);
    const firstId = randomUUID();
    await insertPendingAttachment(first, {
      id: firstId,
      organizationId: input.organizationId,
      uploadedBy: input.userId,
      filename: input.firstFilename,
      contentType: input.contentType,
      sizeBytes: input.sizeBytes,
    });

    await second.query("begin");
    await second.query("set local role tcktr_app");
    await setClaims(second, input.userId);
    const secondId = randomUUID();
    let settled = false;
    const secondInsert = failureOf(
      insertPendingAttachment(second, {
        id: secondId,
        organizationId: input.organizationId,
        uploadedBy: input.userId,
        filename: input.secondFilename,
        contentType: input.contentType,
        sizeBytes: input.sizeBytes,
      }),
    ).then(
      (error) => {
        settled = true;
        return error;
      },
      (error: unknown) => {
        settled = true;
        throw error;
      },
    );

    await waitForApplicationLock(
      input.monitor,
      input.secondApplicationName,
      () => settled,
    );
    await first.query("commit");
    const loserError = await secondInsert;
    await second.query("rollback");
    return loserError;
  } finally {
    await first.query("rollback").catch(() => undefined);
    await second.query("rollback").catch(() => undefined);
    await first.end();
    await second.end();
  }
}
