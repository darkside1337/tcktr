import "server-only";
import { logError } from "@/lib/observability/logger";
import { deleteStoredObjects, removeAvatarObjects } from "@/lib/storage";
import {
  createCronMeter,
  CronBudgetExceededError,
  type CronMeter,
} from "@/lib/cron/meter";
import {
  beginDemoPurge,
  completeDemoPurge,
  listDueDemoAssignments,
  purgeDemoDomain,
  reapStaleDemoProvisioning,
  retireDemoAssignment,
  type DemoDueAssignment,
  type DemoPurgeCompletion,
  type DemoRetiredAssignment,
} from "./assignments";
import {
  deleteDemoAuthUsersByIds,
  findDemoAuthUsersForAssignment,
} from "./auth-users";

export const DEMO_SWEEP_BUDGET_MS = 25_000;
export const DEMO_SWEEP_MAX_EXTERNAL_CALLS = 45;
export const DEMO_LAZY_SWEEP_MAX_EXTERNAL_CALLS = 20;
export const DEMO_SWEEP_DEFAULT_LIMIT = 25;

export type PurgeDemoAssignmentOptions = {
  authUserIds?: readonly string[];
  lookupAuthUsersByEmail?: boolean;
  meter?: CronMeter;
};

export type DemoSweepSummary = {
  reaped: number;
  due: number;
  purged: number;
  failed: number;
};

export type DemoSweepDeps = {
  reapStaleDemoProvisioning?: typeof reapStaleDemoProvisioning;
  listDueDemoAssignments?: typeof listDueDemoAssignments;
  purgeDemoAssignment?: typeof purgeDemoAssignment;
  logError?: typeof logError;
};

export type DemoSweepOptions = {
  limit?: number;
  now?: () => number;
  budgetMs?: number;
  deadlineAt?: number;
  maxExternalCalls?: number;
  maxItems?: number;
  meter?: CronMeter;
  deps?: DemoSweepDeps;
};

function budgetErrorFor(meter: CronMeter): CronBudgetExceededError {
  const reason = meter.snapshot().stopReason;
  return new CronBudgetExceededError(
    reason === "deadline" || reason === "items" ? reason : "external_calls",
  );
}

function reserveExternalCalls(meter: CronMeter | undefined, count = 1): void {
  if (!meter) return;
  if (meter.isExpired()) {
    throw new CronBudgetExceededError("deadline");
  }
  if (count <= 0) return;
  if (!meter.tryExternalCalls(count)) {
    if (meter.snapshot().stopReason === "none") {
      meter.stop("external_calls");
    }
    throw budgetErrorFor(meter);
  }
}

export async function purgeDemoAssignment(
  assignmentId: string,
  options: PurgeDemoAssignmentOptions = {},
): Promise<DemoPurgeCompletion> {
  const meter = options.meter;
  reserveExternalCalls(meter);
  const snapshot = await beginDemoPurge(assignmentId);
  if (snapshot.state === "purged") {
    reserveExternalCalls(meter);
    return completeDemoPurge(assignmentId);
  }

  const authUserIds = new Set(options.authUserIds ?? []);
  if (authUserIds.size === 0 || options.lookupAuthUsersByEmail) {
    reserveExternalCalls(meter);
    const discovered = await findDemoAuthUsersForAssignment(assignmentId, {
      ...(meter ? { meter, firstPageReserved: true } : {}),
    });
    for (const user of discovered) authUserIds.add(user.id);
  }
  if (authUserIds.size > 0) {
    reserveExternalCalls(meter, authUserIds.size);
    await deleteDemoAuthUsersByIds([...authUserIds]);
  }

  reserveExternalCalls(meter);
  await purgeDemoDomain(assignmentId);

  if (snapshot.attachmentPaths.length > 0) {
    reserveExternalCalls(meter);
    await deleteStoredObjects(snapshot.attachmentPaths);
  }
  if (snapshot.avatarPaths.length > 0) {
    reserveExternalCalls(meter);
    await removeAvatarObjects(snapshot.avatarPaths);
  }

  reserveExternalCalls(meter);
  return completeDemoPurge(assignmentId);
}

export async function purgeDemoTokenByHash(
  tokenHash: string,
): Promise<string | null> {
  const retired = await retireDemoAssignment(tokenHash);
  if (!retired) return null;
  await purgeDemoAssignment(retired.assignmentId);
  return retired.assignmentId;
}

export async function runDemoSweep(
  options: DemoSweepOptions = {},
): Promise<DemoSweepSummary> {
  const limit = Math.max(
    1,
    Math.min(100, Math.trunc(options.limit ?? DEMO_SWEEP_DEFAULT_LIMIT)),
  );
  const meter =
    options.meter ??
    createCronMeter({
      job: "demo",
      now: options.now,
      budgetMs: options.budgetMs ?? DEMO_SWEEP_BUDGET_MS,
      deadlineAt: options.deadlineAt,
      maxExternalCalls:
        options.maxExternalCalls ?? DEMO_SWEEP_MAX_EXTERNAL_CALLS,
      maxItems: options.maxItems ?? limit,
    });
  const reapStale =
    options.deps?.reapStaleDemoProvisioning ?? reapStaleDemoProvisioning;
  const listDue =
    options.deps?.listDueDemoAssignments ?? listDueDemoAssignments;
  const purge = options.deps?.purgeDemoAssignment ?? purgeDemoAssignment;
  const logSweepError = options.deps?.logError ?? logError;

  let reapedRows: DemoRetiredAssignment[] = [];
  if (!meter.isExhausted()) {
    const available = meter.remainingItems();
    if (available > 0 && meter.tryExternalCall()) {
      reapedRows = await reapStale(Math.min(limit, available));
      if (reapedRows.length > 0) {
        if (meter.tryItems(reapedRows.length)) {
          meter.recordProcessed(reapedRows.length);
        } else {
          meter.stop("items");
        }
      }
    }
  }

  let due: DemoDueAssignment[] = [];
  let dueListed = false;
  if (!meter.isExhausted() && meter.remainingItems() > 0) {
    if (meter.tryExternalCall()) {
      due = await listDue(limit);
      dueListed = true;
    }
  }

  let purged = 0;
  let failed = 0;
  for (const entry of due) {
    if (meter.isExhausted()) break;
    if (meter.remainingItems() < 1) {
      meter.tryItems(1);
      break;
    }
    try {
      await purge(entry.assignmentId, { meter });
      meter.tryItems(1);
      purged += 1;
      meter.recordProcessed(1);
    } catch (error) {
      if (error instanceof CronBudgetExceededError) {
        meter.stop(error.reason);
        break;
      }
      meter.tryItems(1);
      failed += 1;
      meter.recordFailed(1);
      await logSweepError("demo.sweep.purge.failed", error, {
        route: "demo.sweep",
      });
    }
  }

  if (!dueListed) {
    meter.setRemaining(null, false);
  } else {
    const remainingDue = Math.max(0, due.length - purged);
    if (due.length < limit) {
      meter.setRemaining(remainingDue, true);
    } else {
      meter.setRemaining(null, false, remainingDue);
    }
  }
  if (!meter.isExhausted()) {
    meter.stop(dueListed && due.length < limit ? "completed" : "batch_limit");
  }

  return {
    reaped: reapedRows.length,
    due: due.length,
    purged,
    failed,
  };
}

export async function runLazyDemoSweep(limit = 5): Promise<void> {
  try {
    await runDemoSweep({
      limit,
      maxExternalCalls: DEMO_LAZY_SWEEP_MAX_EXTERNAL_CALLS,
    });
  } catch (error) {
    await logError("demo.sweep.lazy.failed", error, { route: "demo.lazy" });
  }
}
