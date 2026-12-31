import "server-only";
import { logError } from "@/lib/observability/logger";
import { deleteStoredObjects, removeAvatarObjects } from "@/lib/storage";
import {
  createCronMeter,
  CronBudgetExceededError,
  type CronMeter,
} from "@/lib/cron/meter";
import {
  DEMO_PERSONAS,
  type DemoAssignmentState,
} from "@/features/demo/domain";
import {
  beginDemoPurge,
  completeDemoPurge,
  finishDemoStorageReconciliation,
  listDueDemoAssignments,
  purgeDemoDomain,
  reapStaleDemoProvisioning,
  retireDemoAssignment,
  runDemoPurgePreflight,
  type DemoDueAssignment,
  type DemoPurgeCompletion,
  type DemoPurgePreflightResult,
  type DemoRetiredAssignment,
} from "./assignments";
import {
  deleteVerifiedDemoAuthUsers,
  type DemoAuthUserEntry,
} from "./auth-users";

export const DEMO_SWEEP_BUDGET_MS = 25_000;
export const DEMO_SWEEP_MAX_EXTERNAL_CALLS = 45;
export const DEMO_LAZY_SWEEP_MAX_EXTERNAL_CALLS = 20;
export const DEMO_SWEEP_DEFAULT_LIMIT = 25;

export type PurgeDemoAssignmentOptions = {
  meter?: CronMeter;
};

export type DemoPurgePreflightFailure = {
  status: "preflight_failed";
  assignmentId: string;
  state: DemoAssignmentState;
  failedChecks: string[];
  unexpected: Record<string, unknown>;
  personaUserIds: Record<(typeof DEMO_PERSONAS)[number], string | null>;
  checkedAt: string;
};

export type DemoPurgeCompletionOutcome = DemoPurgeCompletion & {
  status: "purged" | "reconciling";
  storageReconciledAt: string | null;
};

export type DemoPurgeOutcome =
  DemoPurgeCompletionOutcome | DemoPurgePreflightFailure;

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

function personaEntries(
  personaUserIds: Readonly<Record<string, string | null>>,
): DemoAuthUserEntry[] {
  const entries: DemoAuthUserEntry[] = [];
  for (const persona of DEMO_PERSONAS) {
    const userId = personaUserIds[persona];
    if (typeof userId === "string" && userId !== "") {
      entries.push({ userId, persona });
    }
  }
  return entries;
}

function failureFromPreflight(
  preflight: DemoPurgePreflightResult,
): DemoPurgePreflightFailure {
  return {
    status: "preflight_failed",
    assignmentId: preflight.assignmentId,
    state: preflight.state,
    failedChecks: preflight.failedChecks,
    unexpected: preflight.unexpected,
    personaUserIds: preflight.personaUserIds,
    checkedAt: preflight.checkedAt,
  };
}

function emitPreflightFailureLog(failure: DemoPurgePreflightFailure): void {
  const record = {
    timestamp: new Date().toISOString(),
    level: "error",
    event: "demo.purge.preflight_failed",
    assignmentId: failure.assignmentId,
    state: failure.state,
    failedChecks: failure.failedChecks,
    unexpected: failure.unexpected,
  };
  console.error(JSON.stringify(record));
}

async function deleteSnapshotPaths(
  input: {
    attachmentPaths: readonly string[];
    avatarPaths: readonly string[];
  },
  meter: CronMeter | undefined,
): Promise<void> {
  if (input.attachmentPaths.length > 0) {
    reserveExternalCalls(meter);
    await deleteStoredObjects(input.attachmentPaths);
  }
  if (input.avatarPaths.length > 0) {
    reserveExternalCalls(meter);
    await removeAvatarObjects(input.avatarPaths);
  }
}

export async function purgeDemoAssignment(
  assignmentId: string,
  options: PurgeDemoAssignmentOptions = {},
): Promise<DemoPurgeOutcome> {
  const meter = options.meter;
  reserveExternalCalls(meter);
  const snapshot = await beginDemoPurge(assignmentId);

  reserveExternalCalls(meter);
  const preflight = await runDemoPurgePreflight(assignmentId);
  if (!preflight.ok) {
    const failure = failureFromPreflight(preflight);
    emitPreflightFailureLog(failure);
    return failure;
  }

  if (snapshot.state === "purged") {
    await deleteSnapshotPaths(
      {
        attachmentPaths: preflight.attachmentPaths,
        avatarPaths: preflight.avatarPaths,
      },
      meter,
    );
    reserveExternalCalls(meter);
    const finished = await finishDemoStorageReconciliation(assignmentId);
    reserveExternalCalls(meter);
    const completion = await completeDemoPurge(assignmentId);
    const reconciled = finished.storageReconciledAt !== null;
    return {
      ...completion,
      status: reconciled ? "purged" : "reconciling",
      storageReconciledAt: finished.storageReconciledAt,
    };
  }

  // Domain purge revalidates ownership atomically and runs before Auth
  // deletion, so any preflight/revalidation failure leaves Auth users, domain
  // rows and Storage untouched.
  reserveExternalCalls(meter);
  await purgeDemoDomain(assignmentId);

  const entries = personaEntries(preflight.personaUserIds);
  if (entries.length > 0) {
    reserveExternalCalls(meter, entries.length * 2);
    const deletion = await deleteVerifiedDemoAuthUsers(assignmentId, entries);
    if (deletion.unverified.length > 0) {
      const failure: DemoPurgePreflightFailure = {
        ...failureFromPreflight(preflight),
        failedChecks: ["admin_auth_ownership_mismatch"],
        unexpected: { admin_auth_ownership_mismatch: deletion.unverified },
      };
      emitPreflightFailureLog(failure);
      return failure;
    }
  }

  await deleteSnapshotPaths(
    {
      attachmentPaths: preflight.attachmentPaths,
      avatarPaths: preflight.avatarPaths,
    },
    meter,
  );

  reserveExternalCalls(meter);
  const completion = await completeDemoPurge(assignmentId);
  return {
    ...completion,
    status: "purged",
    storageReconciledAt: null,
  };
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
      const outcome = await purge(entry.assignmentId, { meter });
      if (outcome.status === "preflight_failed") {
        meter.tryItems(1);
        failed += 1;
        meter.recordFailed(1);
        await logSweepError(
          "demo.sweep.purge.preflight_failed",
          new Error("demo purge preflight failed"),
          { route: "demo.sweep" },
        );
        continue;
      }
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
