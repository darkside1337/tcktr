import "server-only";
import { logError } from "@/lib/observability/logger";
import { deleteStoredObject, removeAvatarObject } from "@/lib/storage";
import {
  beginDemoPurge,
  completeDemoPurge,
  listDueDemoAssignments,
  purgeDemoDomain,
  reapStaleDemoProvisioning,
  retireDemoAssignment,
  type DemoPurgeCompletion,
} from "./assignments";
import {
  deleteDemoAuthUsersByIds,
  findDemoAuthUsersForAssignment,
} from "./auth-users";

export type PurgeDemoAssignmentOptions = {
  authUserIds?: readonly string[];
  lookupAuthUsersByEmail?: boolean;
};

export type DemoSweepSummary = {
  reaped: number;
  due: number;
  purged: number;
  failed: number;
};

export async function purgeDemoAssignment(
  assignmentId: string,
  options: PurgeDemoAssignmentOptions = {},
): Promise<DemoPurgeCompletion> {
  const snapshot = await beginDemoPurge(assignmentId);
  if (snapshot.state === "purged") {
    return completeDemoPurge(assignmentId);
  }

  const authUserIds = new Set(options.authUserIds ?? []);
  if (authUserIds.size === 0 || options.lookupAuthUsersByEmail) {
    const discovered = await findDemoAuthUsersForAssignment(assignmentId);
    for (const user of discovered) authUserIds.add(user.id);
  }
  if (authUserIds.size > 0) {
    await deleteDemoAuthUsersByIds([...authUserIds]);
  }

  await purgeDemoDomain(assignmentId);

  for (const path of snapshot.attachmentPaths) {
    await deleteStoredObject(path);
  }
  for (const path of snapshot.avatarPaths) {
    await removeAvatarObject(path);
  }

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
  options: { limit?: number } = {},
): Promise<DemoSweepSummary> {
  const limit = Math.max(1, Math.min(100, Math.trunc(options.limit ?? 25)));
  const reapedRows = await reapStaleDemoProvisioning(limit);
  const due = await listDueDemoAssignments(limit);
  let purged = 0;
  let failed = 0;
  for (const entry of due) {
    try {
      await purgeDemoAssignment(entry.assignmentId);
      purged += 1;
    } catch (error) {
      failed += 1;
      await logError("demo.sweep.purge.failed", error, {
        route: "demo.sweep",
      });
    }
  }
  return { reaped: reapedRows.length, due: due.length, purged, failed };
}

export async function runLazyDemoSweep(limit = 5): Promise<void> {
  try {
    await runDemoSweep({ limit });
  } catch (error) {
    await logError("demo.sweep.lazy.failed", error, { route: "demo.lazy" });
  }
}
