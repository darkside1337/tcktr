import "server-only";
import { sql } from "drizzle-orm";
import { withUserTransaction } from "@/lib/db/with-user-transaction";
import { createStorageAdmin, type StoredObjectPage } from "@/lib/storage";
import {
  createCronMeter,
  type CronMeter,
  type CronMeterSnapshot,
} from "@/lib/cron/meter";
import {
  ATTACHMENT_CRON_REAP_LIMIT,
  ATTACHMENT_CRON_REAP_MAX_BATCHES,
  reapAttachments,
  type AttachmentReapSummary,
} from "./mutations";

// One cron invocation stays well below the route's maxDuration; whatever it
// does not finish is picked up by the next run because every step is idempotent.
export const ATTACHMENT_CLEANUP_PAGE_SIZE = 500;
export const ATTACHMENT_CLEANUP_MAX_OBJECTS = 5_000;
export const ATTACHMENT_CLEANUP_MAX_EXTERNAL_CALLS = 45;
export const ATTACHMENT_CLEANUP_BUDGET_MS = 50_000;

export type AttachmentCleanupSummary = {
  reaped: AttachmentReapSummary;
  objectsScanned: number;
  orphansRemoved: number;
  orphanDeleteFailed: number;
  completed: boolean;
  deadlineReached: boolean;
  metrics: CronMeterSnapshot;
};

export type AttachmentCleanupDeps = {
  listPage?: (input: {
    offset: number;
    limit: number;
  }) => Promise<StoredObjectPage>;
  findOrphans?: (paths: readonly string[]) => Promise<string[]>;
  deleteObject?: (path: string) => Promise<void>;
  reap?: typeof reapAttachments;
  now?: () => number;
};

export type AttachmentCleanupOptions = {
  pageSize?: number;
  maxObjects?: number;
  maxExternalCalls?: number;
  budgetMs?: number;
  deadlineAt?: number;
  meter?: CronMeter;
};

export type OrphanDrainDeps = {
  listPage: (input: {
    offset: number;
    limit: number;
  }) => Promise<StoredObjectPage>;
  findOrphans: (paths: readonly string[]) => Promise<string[]>;
  deleteObject: (path: string) => Promise<void>;
  now: () => number;
};

export type OrphanDrainOptions = {
  pageSize?: number;
  maxObjects?: number;
  deadlineAt?: number;
  meter?: CronMeter;
};

export type OrphanDrainSummary = {
  objectsScanned: number;
  orphansRemoved: number;
  orphanDeleteFailed: number;
  completed: boolean;
  deadlineReached: boolean;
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

// Lists one page, checks it, deletes its orphans, then moves to the next page.
// The offset is corrected for deletions so a page is never skipped mid-run, and
// the cap/deadline/budget stop the loop with the remainder left for the next run.
export async function drainOrphanObjects(
  deps: OrphanDrainDeps,
  options: OrphanDrainOptions = {},
): Promise<OrphanDrainSummary> {
  const meter = options.meter;
  const pageSize = options.pageSize ?? ATTACHMENT_CLEANUP_PAGE_SIZE;
  const maxObjects =
    options.maxObjects ??
    (meter ? meter.maxItems : ATTACHMENT_CLEANUP_MAX_OBJECTS);
  const deadlineAt =
    options.deadlineAt ?? meter?.deadlineAt ?? Number.POSITIVE_INFINITY;

  let offset = 0;
  let objectsScanned = 0;
  let orphansRemoved = 0;
  let orphanDeleteFailed = 0;
  let completed = false;
  let deadlineReached = false;

  for (;;) {
    if (meter) {
      if (meter.isExpired()) {
        deadlineReached = true;
        break;
      }
      if (meter.isExhausted()) {
        break;
      }
    } else if (deps.now() >= deadlineAt) {
      deadlineReached = true;
      break;
    }
    if (objectsScanned >= maxObjects) {
      break;
    }

    if (meter && !meter.tryExternalCall()) {
      if (meter.isExpired()) deadlineReached = true;
      break;
    }
    const page = await deps.listPage({ offset, limit: pageSize });
    const unique: string[] = [];
    const seen = new Set<string>();
    for (const path of page.paths) {
      if (!path || seen.has(path)) continue;
      seen.add(path);
      unique.push(path);
    }

    const remainingObjects = Math.max(0, maxObjects - objectsScanned);
    const remainingItems = meter
      ? Math.min(remainingObjects, meter.remainingItems())
      : remainingObjects;
    const considered = unique.slice(0, remainingItems);

    let deletedFromPage = 0;
    if (considered.length > 0) {
      if (meter && !meter.tryExternalCall()) {
        if (meter.isExpired()) deadlineReached = true;
        break;
      }
      if (meter && !meter.tryItems(considered.length)) {
        break;
      }
      objectsScanned += considered.length;
      const orphans = await deps.findOrphans(considered);
      for (const path of orphans) {
        if (meter) {
          if (meter.isExpired()) {
            deadlineReached = true;
            break;
          }
          if (!meter.tryExternalCall()) {
            if (meter.isExpired()) deadlineReached = true;
            break;
          }
        } else if (deps.now() >= deadlineAt) {
          deadlineReached = true;
          break;
        }
        try {
          await deps.deleteObject(path);
          orphansRemoved += 1;
          deletedFromPage += 1;
        } catch {
          orphanDeleteFailed += 1;
        }
      }
    }

    if (deadlineReached) {
      break;
    }
    if (meter?.isExhausted()) {
      break;
    }
    if (objectsScanned >= maxObjects) {
      break;
    }
    if (page.nextOffset === null) {
      completed = true;
      break;
    }
    // Deleted objects shift later entries left, so rewind the offset by them.
    offset = offset + page.paths.length - deletedFromPage;
  }

  return {
    objectsScanned,
    orphansRemoved,
    orphanDeleteFailed,
    completed,
    deadlineReached,
  };
}

// Daily maintenance job: expires/reclaims stale reservations via the existing
// reaper, then removes storage objects without a live reservation row. Safe to
// run repeatedly; every step is idempotent and bounded by the run deadline and
// explicit item/external-call budgets.
export async function runAttachmentCleanup(
  deps: AttachmentCleanupDeps = {},
  options: AttachmentCleanupOptions = {},
): Promise<AttachmentCleanupSummary> {
  const now = options.meter ? options.meter.now : (deps.now ?? Date.now);
  const meter =
    options.meter ??
    createCronMeter({
      job: "attachments",
      now,
      budgetMs: options.budgetMs ?? ATTACHMENT_CLEANUP_BUDGET_MS,
      deadlineAt: options.deadlineAt,
      maxExternalCalls:
        options.maxExternalCalls ?? ATTACHMENT_CLEANUP_MAX_EXTERNAL_CALLS,
      maxItems: options.maxObjects ?? ATTACHMENT_CLEANUP_MAX_OBJECTS,
    });
  const session =
    !deps.listPage || !deps.deleteObject ? createStorageAdmin() : null;
  const listPage = deps.listPage ?? ((input) => session!.listPage(input));
  const deleteObject =
    deps.deleteObject ?? ((path) => session!.deleteObject(path));
  const findOrphans = deps.findOrphans ?? findOrphanPaths;
  const reap = deps.reap ?? reapAttachments;

  let reaped: AttachmentReapSummary = {
    attempted: 0,
    reclaimed: 0,
    failed: 0,
  };
  let reapLimit = 0;
  if (!meter.isExhausted()) {
    reapLimit = Math.max(
      1,
      Math.min(ATTACHMENT_CRON_REAP_LIMIT, meter.remainingItems()),
    );
    reaped = await reap(
      { deleteObject },
      {
        limit: reapLimit,
        maxBatches: ATTACHMENT_CRON_REAP_MAX_BATCHES,
        respectLock: false,
        deadlineAt: meter.deadlineAt,
        now,
        meter,
      },
    );
  }
  const drained = await drainOrphanObjects(
    { listPage, findOrphans, deleteObject, now },
    {
      pageSize: options.pageSize,
      maxObjects: options.maxObjects,
      deadlineAt: meter.deadlineAt,
      meter,
    },
  );

  meter.recordProcessed(reaped.reclaimed + drained.orphansRemoved);
  meter.recordFailed(reaped.failed + drained.orphanDeleteFailed);

  const reapBatchSaturated =
    reapLimit > 0 &&
    reaped.attempted >= reapLimit * ATTACHMENT_CRON_REAP_MAX_BATCHES;
  const completed =
    drained.completed && !reapBatchSaturated && !meter.isExhausted();
  if (completed) {
    meter.setRemaining(0, true);
    meter.stop("completed");
  } else {
    meter.setRemaining(null, false);
    if (!meter.isExhausted()) meter.stop("batch_limit");
  }

  return {
    reaped,
    objectsScanned: drained.objectsScanned,
    orphansRemoved: drained.orphansRemoved,
    orphanDeleteFailed: drained.orphanDeleteFailed,
    completed,
    deadlineReached: drained.deadlineReached,
    metrics: meter.snapshot(),
  };
}
