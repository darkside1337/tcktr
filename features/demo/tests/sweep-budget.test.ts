import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  logError: vi.fn(),
  deleteStoredObjects: vi.fn(),
  removeAvatarObjects: vi.fn(),
  beginDemoPurge: vi.fn(),
  completeDemoPurge: vi.fn(),
  finishDemoStorageReconciliation: vi.fn(),
  listDueDemoAssignments: vi.fn(),
  purgeDemoDomain: vi.fn(),
  reapStaleDemoProvisioning: vi.fn(),
  retireDemoAssignment: vi.fn(),
  runDemoPurgePreflight: vi.fn(),
  deleteVerifiedDemoAuthUsers: vi.fn(),
}));

vi.mock("@/lib/observability/logger", () => ({
  logError: mocks.logError,
}));
vi.mock("@/lib/storage", () => ({
  deleteStoredObjects: mocks.deleteStoredObjects,
  removeAvatarObjects: mocks.removeAvatarObjects,
}));
vi.mock("@/features/demo/server/assignments", () => ({
  beginDemoPurge: mocks.beginDemoPurge,
  completeDemoPurge: mocks.completeDemoPurge,
  finishDemoStorageReconciliation: mocks.finishDemoStorageReconciliation,
  listDueDemoAssignments: mocks.listDueDemoAssignments,
  purgeDemoDomain: mocks.purgeDemoDomain,
  reapStaleDemoProvisioning: mocks.reapStaleDemoProvisioning,
  retireDemoAssignment: mocks.retireDemoAssignment,
  runDemoPurgePreflight: mocks.runDemoPurgePreflight,
}));
vi.mock("@/features/demo/server/auth-users", () => ({
  deleteVerifiedDemoAuthUsers: mocks.deleteVerifiedDemoAuthUsers,
}));

import { CronBudgetExceededError, createCronMeter } from "@/lib/cron/meter";
import {
  DEMO_LAZY_SWEEP_MAX_EXTERNAL_CALLS,
  DEMO_SWEEP_MAX_EXTERNAL_CALLS,
  purgeDemoAssignment,
  runDemoSweep,
  runLazyDemoSweep,
} from "@/features/demo/server/purge";

function dueEntry(
  id: string,
  reason: "expired" | "storage_reconciliation" = "expired",
) {
  return {
    assignmentId: id,
    state: reason === "expired" ? ("active" as const) : ("purged" as const),
    reason,
    idleExpiresAt: null,
    expiresAt: null,
    createdAt: "2026-01-01T00:00:00.000Z",
    purgingStartedAt: null,
  };
}

function snapshot(
  assignmentId: string,
  attachmentPaths: string[] = [],
  state: "purging" | "purged" = "purging",
) {
  return {
    assignmentId,
    state,
    purgingStartedAt: "2026-01-01T00:00:00.000Z",
    organizationIds: [],
    attachmentPaths,
    avatarPaths: [],
  };
}

function completion(assignmentId: string) {
  return {
    assignmentId,
    state: "purged" as const,
    purgedAt: "2026-01-01T00:00:00.000Z",
    organizationIds: [],
    attachmentPaths: [],
    avatarPaths: [],
  };
}

function preflightOk(
  assignmentId: string,
  input: {
    personaUserIds?: Record<string, string | null>;
    attachmentPaths?: string[];
    avatarPaths?: string[];
    state?: "purging" | "purged";
  } = {},
) {
  return {
    assignmentId,
    ok: true,
    state: input.state ?? "purging",
    failedChecks: [],
    unexpected: {},
    personaUserIds: {
      customer: null,
      agent: null,
      owner: null,
      ...input.personaUserIds,
    },
    attachmentPaths: input.attachmentPaths ?? [],
    avatarPaths: input.avatarPaths ?? [],
    checkedAt: "2026-01-01T00:00:00.000Z",
  };
}

beforeEach(() => {
  vi.clearAllMocks();
  mocks.reapStaleDemoProvisioning.mockResolvedValue([]);
  mocks.listDueDemoAssignments.mockResolvedValue([]);
  mocks.deleteVerifiedDemoAuthUsers.mockResolvedValue({
    deleted: [],
    missing: [],
    unverified: [],
  });
  mocks.deleteStoredObjects.mockResolvedValue(undefined);
  mocks.removeAvatarObjects.mockResolvedValue(undefined);
  mocks.purgeDemoDomain.mockResolvedValue({
    assignmentId: "a",
    state: "purging",
    domainPurgedAt: "2026-01-01T00:00:00.000Z",
  });
  mocks.beginDemoPurge.mockImplementation(async (id: string) => snapshot(id));
  mocks.completeDemoPurge.mockImplementation(async (id: string) =>
    completion(id),
  );
  mocks.finishDemoStorageReconciliation.mockImplementation(
    async (id: string) => ({
      assignmentId: id,
      state: "purged" as const,
      storageReconciledAt: null,
      storageReconcileUntil: null,
    }),
  );
  mocks.runDemoPurgePreflight.mockImplementation(async (id: string) =>
    preflightOk(id),
  );
});

describe("runDemoSweep bounded continuation", () => {
  it("keeps the default external-call budget within the Free-plan subrequest limit", () => {
    expect(DEMO_SWEEP_MAX_EXTERNAL_CALLS).toBeLessThanOrEqual(45);
  });

  it("caps the lazy sweep at the lower inline-request external-call budget", async () => {
    expect(DEMO_LAZY_SWEEP_MAX_EXTERNAL_CALLS).toBeLessThanOrEqual(20);
    mocks.listDueDemoAssignments.mockResolvedValue(
      ["a", "b", "c", "d", "e"].map((id) => dueEntry(id)),
    );

    await runLazyDemoSweep();

    // reap(1) + list(1) + four complete purges at 4 calls each = 18, then the
    // fifth purge reserves begin(19) + preflight(20) and stops before domain.
    const outbound =
      mocks.reapStaleDemoProvisioning.mock.calls.length +
      mocks.listDueDemoAssignments.mock.calls.length +
      mocks.beginDemoPurge.mock.calls.length +
      mocks.runDemoPurgePreflight.mock.calls.length +
      mocks.purgeDemoDomain.mock.calls.length +
      mocks.completeDemoPurge.mock.calls.length;
    expect(outbound).toBe(DEMO_LAZY_SWEEP_MAX_EXTERNAL_CALLS);
    expect(mocks.completeDemoPurge).toHaveBeenCalledTimes(4);
    expect(mocks.logError).not.toHaveBeenCalled();
  });

  it("stops at the item budget and the next invocation continues deterministically", async () => {
    let queued = ["a", "b", "c"];
    mocks.listDueDemoAssignments.mockImplementation(async (limit: number) =>
      queued.slice(0, limit).map((id) => dueEntry(id)),
    );
    mocks.completeDemoPurge.mockImplementation(async (id: string) => {
      const index = queued.indexOf(id);
      if (index >= 0) queued.splice(index, 1);
      return completion(id);
    });

    const firstMeter = createCronMeter({
      job: "demo",
      now: () => 0,
      deadlineAt: 100,
      maxExternalCalls: 50,
      maxItems: 1,
    });
    const first = await runDemoSweep({ limit: 3, meter: firstMeter });
    expect(first).toEqual({ reaped: 0, due: 3, purged: 1, failed: 0 });
    expect(queued).toEqual(["b", "c"]);
    expect(firstMeter.snapshot()).toMatchObject({
      processed: 1,
      failed: 0,
      remaining: null,
      remainingKnown: false,
      stopReason: "items",
    });

    const secondMeter = createCronMeter({
      job: "demo",
      now: () => 0,
      deadlineAt: 100,
      maxExternalCalls: 50,
      maxItems: 1,
    });
    const second = await runDemoSweep({ limit: 3, meter: secondMeter });
    expect(second).toEqual({ reaped: 0, due: 2, purged: 1, failed: 0 });
    expect(queued).toEqual(["c"]);

    const thirdMeter = createCronMeter({
      job: "demo",
      now: () => 0,
      deadlineAt: 100,
      maxExternalCalls: 50,
      maxItems: 3,
    });
    const third = await runDemoSweep({ limit: 3, meter: thirdMeter });
    expect(third).toEqual({ reaped: 0, due: 1, purged: 1, failed: 0 });
    expect(queued).toEqual([]);
    expect(thirdMeter.snapshot()).toMatchObject({
      processed: 1,
      remaining: 0,
      remainingKnown: true,
      stopReason: "completed",
    });
  });

  it("stops at the wall deadline without calling the next assignment", async () => {
    let time = 0;
    mocks.listDueDemoAssignments.mockResolvedValue([
      dueEntry("a"),
      dueEntry("b"),
    ]);
    mocks.completeDemoPurge.mockImplementation(async (id: string) => {
      time += 10;
      return completion(id);
    });

    const meter = createCronMeter({
      job: "demo",
      now: () => time,
      deadlineAt: 15,
      maxExternalCalls: 50,
      maxItems: 25,
    });
    const summary = await runDemoSweep({ limit: 2, meter });

    expect(summary).toEqual({ reaped: 0, due: 2, purged: 2, failed: 0 });
    expect(meter.snapshot().budget.deadlineReached).toBe(true);
  });

  it("defers the current assignment when a purge hits the external-call budget", async () => {
    mocks.listDueDemoAssignments.mockResolvedValue([
      dueEntry("a"),
      dueEntry("b"),
    ]);

    const meter = createCronMeter({
      job: "demo",
      now: () => 0,
      deadlineAt: 100,
      maxExternalCalls: 2,
      maxItems: 25,
    });
    const summary = await runDemoSweep({ limit: 2, meter });

    expect(summary).toEqual({ reaped: 0, due: 2, purged: 0, failed: 0 });
    expect(mocks.completeDemoPurge).not.toHaveBeenCalled();
    expect(mocks.logError).not.toHaveBeenCalled();
    expect(meter.snapshot()).toMatchObject({
      processed: 0,
      failed: 0,
      remaining: null,
      remainingKnown: false,
      stopReason: "external_calls",
    });
  });

  it("counts failed assignments and keeps going within budget", async () => {
    mocks.listDueDemoAssignments.mockResolvedValue([
      dueEntry("a"),
      dueEntry("b"),
    ]);
    mocks.completeDemoPurge.mockImplementation(async (id: string) => {
      if (id === "a") throw new Error("transient");
      return completion(id);
    });

    const meter = createCronMeter({
      job: "demo",
      now: () => 0,
      deadlineAt: 100,
      maxExternalCalls: 50,
      maxItems: 25,
    });
    const summary = await runDemoSweep({ limit: 2, meter });

    expect(summary).toEqual({ reaped: 0, due: 2, purged: 1, failed: 1 });
    expect(mocks.logError).toHaveBeenCalledWith(
      "demo.sweep.purge.failed",
      expect.any(Error),
      { route: "demo.sweep" },
    );
    expect(meter.snapshot()).toMatchObject({
      processed: 1,
      failed: 1,
      remaining: null,
      remainingKnown: false,
      stopReason: "batch_limit",
    });
  });

  it("counts structured preflight failures as failed and continues", async () => {
    mocks.listDueDemoAssignments.mockResolvedValue([
      dueEntry("a"),
      dueEntry("b"),
    ]);
    mocks.runDemoPurgePreflight.mockImplementation(async (id: string) =>
      id === "a"
        ? {
            ...preflightOk(id),
            ok: false,
            failedChecks: ["unexpected_org_membership"],
            unexpected: { unexpected_org_membership: [{ userId: "real-1" }] },
          }
        : preflightOk(id),
    );

    const summary = await runDemoSweep({
      limit: 2,
      meter: createCronMeter({
        job: "demo",
        now: () => 0,
        deadlineAt: 100,
        maxExternalCalls: 50,
        maxItems: 25,
      }),
    });

    expect(summary).toEqual({ reaped: 0, due: 2, purged: 1, failed: 1 });
    expect(mocks.logError).toHaveBeenCalledWith(
      "demo.sweep.purge.preflight_failed",
      expect.any(Error),
      { route: "demo.sweep" },
    );
    expect(mocks.purgeDemoDomain).toHaveBeenCalledTimes(1);
  });

  it("reports remaining as unknown when reaping exhausts the item budget before listing due work", async () => {
    mocks.reapStaleDemoProvisioning.mockResolvedValue([
      { assignmentId: "stale", state: "purging" },
    ]);
    const meter = createCronMeter({
      job: "demo",
      now: () => 0,
      deadlineAt: 100,
      maxExternalCalls: 50,
      maxItems: 1,
    });

    const summary = await runDemoSweep({ limit: 5, meter });

    expect(summary).toEqual({ reaped: 1, due: 0, purged: 0, failed: 0 });
    expect(mocks.listDueDemoAssignments).not.toHaveBeenCalled();
    const snapshot = meter.snapshot();
    expect(snapshot).toMatchObject({
      remaining: null,
      remainingKnown: false,
      stopReason: "items",
    });
    expect(snapshot.remainingAtLeast).toBeUndefined();
  });

  it("reports remaining as unknown when the deadline expires during reaping", async () => {
    let time = 0;
    mocks.reapStaleDemoProvisioning.mockImplementation(async () => {
      time = 100;
      return [];
    });
    const meter = createCronMeter({
      job: "demo",
      now: () => time,
      deadlineAt: 100,
      maxExternalCalls: 50,
      maxItems: 25,
    });

    const summary = await runDemoSweep({ limit: 5, meter });

    expect(summary).toEqual({ reaped: 0, due: 0, purged: 0, failed: 0 });
    expect(mocks.listDueDemoAssignments).not.toHaveBeenCalled();
    expect(meter.snapshot()).toMatchObject({
      remaining: null,
      remainingKnown: false,
      stopReason: "deadline",
    });
  });

  it("meters the reap call and does not report a due backlog when budget stops before listing", async () => {
    const meter = createCronMeter({
      job: "demo",
      now: () => 0,
      deadlineAt: 100,
      maxExternalCalls: 1,
      maxItems: 25,
    });

    const summary = await runDemoSweep({ limit: 5, meter });

    expect(summary).toEqual({ reaped: 0, due: 0, purged: 0, failed: 0 });
    expect(mocks.reapStaleDemoProvisioning).toHaveBeenCalledTimes(1);
    expect(mocks.listDueDemoAssignments).not.toHaveBeenCalled();
    expect(meter.snapshot()).toMatchObject({
      remaining: null,
      remainingKnown: false,
      stopReason: "external_calls",
      budget: { externalCalls: 1 },
    });
  });

  it("uses the legacy count-only summary shape", async () => {
    mocks.reapStaleDemoProvisioning.mockResolvedValue([
      { assignmentId: "stale", state: "purging" },
    ]);
    mocks.listDueDemoAssignments.mockResolvedValue([dueEntry("stale")]);

    const meter = createCronMeter({
      job: "demo",
      now: () => 0,
      deadlineAt: 100,
      maxExternalCalls: 50,
      maxItems: 25,
    });
    const summary = await runDemoSweep({ limit: 25, meter });
    expect(summary).toEqual({ reaped: 1, due: 1, purged: 1, failed: 0 });
    expect(meter.snapshot().processed).toBe(2);
  });
});

describe("purgeDemoAssignment bounded external calls", () => {
  it("does not delete auth users when the post-domain auth budget is too small", async () => {
    mocks.runDemoPurgePreflight.mockResolvedValue(
      preflightOk("a", {
        personaUserIds: { customer: "u1", agent: "u2", owner: "u3" },
      }),
    );
    const meter = createCronMeter({
      job: "demo",
      now: () => 0,
      deadlineAt: 100,
      maxExternalCalls: 4,
      maxItems: 10,
    });

    await expect(purgeDemoAssignment("a", { meter })).rejects.toBeInstanceOf(
      CronBudgetExceededError,
    );
    expect(mocks.purgeDemoDomain).toHaveBeenCalledTimes(1);
    expect(mocks.deleteVerifiedDemoAuthUsers).not.toHaveBeenCalled();
    expect(mocks.deleteStoredObjects).not.toHaveBeenCalled();
    expect(mocks.removeAvatarObjects).not.toHaveBeenCalled();
    expect(mocks.completeDemoPurge).not.toHaveBeenCalled();
    expect(meter.snapshot()).toMatchObject({
      stopReason: "external_calls",
      budget: { externalCalls: 3 },
    });
  });

  it("leaves Auth and Storage untouched when domain revalidation fails after preflight", async () => {
    mocks.runDemoPurgePreflight.mockResolvedValue(
      preflightOk("a", {
        personaUserIds: { customer: "u1", agent: "u2", owner: "u3" },
        attachmentPaths: ["p1"],
        avatarPaths: ["v1"],
      }),
    );
    mocks.purgeDemoDomain.mockRejectedValue(
      new Error("demo_purge_preflight_failed"),
    );

    await expect(purgeDemoAssignment("a")).rejects.toThrow(
      "demo_purge_preflight_failed",
    );
    expect(mocks.purgeDemoDomain).toHaveBeenCalledTimes(1);
    expect(mocks.deleteVerifiedDemoAuthUsers).not.toHaveBeenCalled();
    expect(mocks.deleteStoredObjects).not.toHaveBeenCalled();
    expect(mocks.removeAvatarObjects).not.toHaveBeenCalled();
    expect(mocks.completeDemoPurge).not.toHaveBeenCalled();
  });

  it("returns a structured preflight failure before Auth, domain or storage deletion", async () => {
    mocks.runDemoPurgePreflight.mockResolvedValue({
      ...preflightOk("a", {
        personaUserIds: { customer: "u1", agent: "u2", owner: "u3" },
      }),
      ok: false,
      failedChecks: ["persona_foreign_membership"],
      unexpected: {
        persona_foreign_membership: [{ membershipId: "m1", userId: "u1" }],
      },
    });
    const errorLog = vi.spyOn(console, "error").mockImplementation(() => {});
    try {
      const outcome = await purgeDemoAssignment("a");
      expect(outcome.status).toBe("preflight_failed");
      if (outcome.status === "preflight_failed") {
        expect(outcome.failedChecks).toEqual(["persona_foreign_membership"]);
      }
      expect(mocks.deleteVerifiedDemoAuthUsers).not.toHaveBeenCalled();
      expect(mocks.purgeDemoDomain).not.toHaveBeenCalled();
      expect(mocks.deleteStoredObjects).not.toHaveBeenCalled();
      expect(mocks.completeDemoPurge).not.toHaveBeenCalled();
      expect(errorLog).toHaveBeenCalled();
    } finally {
      errorLog.mockRestore();
    }
  });

  it("removes each snapshot's storage paths in one batch call and completes on retry under the same budget", async () => {
    const attachments = ["p1", "p2", "p3", "p4", "p5", "p6", "p7", "p8"];
    const avatars = ["v1", "v2", "v3"];
    mocks.beginDemoPurge.mockResolvedValue({
      ...snapshot("a", attachments),
      avatarPaths: avatars,
    });
    mocks.runDemoPurgePreflight.mockResolvedValue(
      preflightOk("a", { attachmentPaths: attachments, avatarPaths: avatars }),
    );
    mocks.removeAvatarObjects.mockRejectedValueOnce(
      new Error("transient storage"),
    );
    const budget = {
      job: "demo" as const,
      now: () => 0,
      deadlineAt: 100,
      maxExternalCalls: 10,
      maxItems: 10,
    };

    await expect(
      purgeDemoAssignment("a", { meter: createCronMeter(budget) }),
    ).rejects.toThrow("transient storage");
    expect(mocks.deleteStoredObjects).toHaveBeenCalledTimes(1);
    expect(mocks.deleteStoredObjects).toHaveBeenCalledWith(attachments);
    expect(mocks.removeAvatarObjects).toHaveBeenCalledTimes(1);
    expect(mocks.removeAvatarObjects).toHaveBeenCalledWith(avatars);
    expect(mocks.completeDemoPurge).not.toHaveBeenCalled();

    mocks.deleteStoredObjects.mockClear();
    mocks.removeAvatarObjects.mockClear();
    const resumedMeter = createCronMeter(budget);
    const resumed = await purgeDemoAssignment("a", { meter: resumedMeter });

    expect(resumed.status).toBe("purged");
    expect(mocks.deleteStoredObjects).toHaveBeenCalledWith(attachments);
    expect(mocks.removeAvatarObjects).toHaveBeenCalledWith(avatars);
    expect(mocks.completeDemoPurge).toHaveBeenCalledWith("a");
    expect(resumedMeter.snapshot().budget.externalCalls).toBe(6);
  });

  it("skips storage batch calls for empty snapshots and meters every outbound step", async () => {
    const meter = createCronMeter({
      job: "demo",
      now: () => 0,
      deadlineAt: 100,
      maxExternalCalls: 10,
      maxItems: 10,
    });

    const result = await purgeDemoAssignment("a", { meter });

    expect(result.status).toBe("purged");
    expect(mocks.deleteStoredObjects).not.toHaveBeenCalled();
    expect(mocks.removeAvatarObjects).not.toHaveBeenCalled();
    // begin, preflight, domain purge, complete.
    expect(meter.snapshot().budget.externalCalls).toBe(4);
  });

  it("meters auth user verification/deletion, domain, storage and completion calls", async () => {
    mocks.runDemoPurgePreflight.mockResolvedValue(
      preflightOk("a", {
        personaUserIds: { customer: "u1", agent: "u2" },
        attachmentPaths: ["p1"],
        avatarPaths: ["v1"],
      }),
    );
    const meter = createCronMeter({
      job: "demo",
      now: () => 0,
      deadlineAt: 100,
      maxExternalCalls: 20,
      maxItems: 10,
    });

    await purgeDemoAssignment("a", { meter });

    expect(mocks.deleteVerifiedDemoAuthUsers).toHaveBeenCalledWith("a", [
      { userId: "u1", persona: "customer" },
      { userId: "u2", persona: "agent" },
    ]);
    // begin(1) + preflight(1) + auth verify/delete reserve(4) + domain(1)
    // + attachments(1) + avatars(1) + complete(1).
    expect(meter.snapshot().budget.externalCalls).toBe(10);
  });

  it("does not start storage work when the budget is exhausted after the domain purge", async () => {
    mocks.runDemoPurgePreflight.mockResolvedValue(
      preflightOk("a", { attachmentPaths: ["p1", "p2"] }),
    );
    const meter = createCronMeter({
      job: "demo",
      now: () => 0,
      deadlineAt: 100,
      maxExternalCalls: 3,
      maxItems: 10,
    });

    await expect(purgeDemoAssignment("a", { meter })).rejects.toBeInstanceOf(
      CronBudgetExceededError,
    );
    expect(mocks.deleteStoredObjects).not.toHaveBeenCalled();
    expect(mocks.completeDemoPurge).not.toHaveBeenCalled();
    expect(meter.snapshot()).toMatchObject({
      stopReason: "external_calls",
      budget: { externalCalls: 3 },
    });
  });

  it("stops when the wall deadline is already reached", async () => {
    let time = 0;
    const meter = createCronMeter({
      job: "demo",
      now: () => time,
      deadlineAt: 10,
      maxExternalCalls: 10,
      maxItems: 10,
    });
    time = 10;

    await expect(purgeDemoAssignment("a", { meter })).rejects.toBeInstanceOf(
      CronBudgetExceededError,
    );
    expect(mocks.beginDemoPurge).not.toHaveBeenCalled();
  });

  it("reconciles purged assignments through preflight, exact snapshot paths and finish", async () => {
    mocks.beginDemoPurge.mockResolvedValue({
      ...snapshot("a", ["p1"], "purged"),
      avatarPaths: ["v1"],
    });
    mocks.runDemoPurgePreflight.mockResolvedValue(
      preflightOk("a", {
        attachmentPaths: ["p1"],
        avatarPaths: ["v1"],
        state: "purged",
      }),
    );
    mocks.finishDemoStorageReconciliation.mockResolvedValue({
      assignmentId: "a",
      state: "purged" as const,
      storageReconciledAt: null,
      storageReconcileUntil: "2026-01-01T00:15:00.000Z",
    });

    const outcome = await purgeDemoAssignment("a");

    expect(outcome.status).toBe("reconciling");
    expect(mocks.deleteStoredObjects).toHaveBeenCalledWith(["p1"]);
    expect(mocks.removeAvatarObjects).toHaveBeenCalledWith(["v1"]);
    expect(mocks.purgeDemoDomain).not.toHaveBeenCalled();
    expect(mocks.deleteVerifiedDemoAuthUsers).not.toHaveBeenCalled();
    expect(mocks.finishDemoStorageReconciliation).toHaveBeenCalledWith("a");
  });
});
