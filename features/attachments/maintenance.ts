import "server-only";
import { sql } from "drizzle-orm";
import { withUserTransaction } from "../../lib/db/with-user-transaction";
import { deleteStoredObject, listStoredObjects } from "../../lib/storage";
import {
  ATTACHMENT_CRON_REAP_LIMIT,
  ATTACHMENT_CRON_REAP_MAX_BATCHES,
  reapAttachments,
  type AttachmentReapSummary,
} from "./mutations";

export type AttachmentCleanupSummary = {
  reaped: AttachmentReapSummary;
  objectsScanned: number;
  orphansRemoved: number;
  orphanDeleteFailed: number;
};

export type AttachmentCleanupDeps = {
  listObjects?: () => Promise<{ path: string }[]>;
  deleteObject?: (path: string) => Promise<void>;
};

const ORPHAN_QUERY_CHUNK = 500;

async function findOrphanPaths(paths: readonly string[]): Promise<string[]> {
  const orphans: string[] = [];
  for (let start = 0; start < paths.length; start += ORPHAN_QUERY_CHUNK) {
    const chunk = paths.slice(start, start + ORPHAN_QUERY_CHUNK);
    const values = sql.join(
      chunk.map((path) => sql`${path}`),
      sql`, `,
    );
    const rows = await withUserTransaction(null, async (tx) => {
      return tx.execute<{ orphans: string[] | null }>(
        sql`select private.attachment_orphan_paths(array[${values}]::text[]) as orphans`,
        "objects",
      );
    });
    orphans.push(...(rows[0]?.orphans ?? []));
  }
  return orphans;
}

// Daily maintenance job: expires/reclaims stale reservations via the existing
// reaper, then removes storage objects without a live reservation row. Safe to
// run repeatedly; every step is idempotent.
export async function runAttachmentCleanup(
  deps: AttachmentCleanupDeps = {},
): Promise<AttachmentCleanupSummary> {
  const listObjects = deps.listObjects ?? listStoredObjects;
  const deleteObject = deps.deleteObject ?? deleteStoredObject;

  const reaped = await reapAttachments(
    { deleteObject },
    {
      limit: ATTACHMENT_CRON_REAP_LIMIT,
      maxBatches: ATTACHMENT_CRON_REAP_MAX_BATCHES,
      respectLock: false,
    },
  );
  const listed = await listObjects();
  const paths = Array.from(
    new Set(listed.map((item) => item.path).filter(Boolean)),
  );
  const orphans = await findOrphanPaths(paths);

  let orphansRemoved = 0;
  let orphanDeleteFailed = 0;
  for (const path of orphans) {
    try {
      await deleteObject(path);
      orphansRemoved += 1;
    } catch {
      orphanDeleteFailed += 1;
    }
  }

  return {
    reaped,
    objectsScanned: paths.length,
    orphansRemoved,
    orphanDeleteFailed,
  };
}
