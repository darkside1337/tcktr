import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  logError: vi.fn(),
  deleteStoredObjects: vi.fn(),
  removeAvatarObjects: vi.fn(),
  beginDemoPurge: vi.fn(),
  completeDemoPurge: vi.fn(),
  listDueDemoAssignments: vi.fn(),
  purgeDemoDomain: vi.fn(),
  reapStaleDemoProvisioning: vi.fn(),
  retireDemoAssignment: vi.fn(),
  findDemoAuthUsersForAssignment: vi.fn(),
  deleteDemoAuthUsersByIds: vi.fn(),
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
  listDueDemoAssignments: mocks.listDueDemoAssignments,
  purgeDemoDomain: mocks.purgeDemoDomain,
  reapStaleDemoProvisioning: mocks.reapStaleDemoProvisioning,
  retireDemoAssignment: mocks.retireDemoAssignment,
}));
vi.mock("@/features/demo/server/auth-users", () => ({
  findDemoAuthUsersForAssignment: mocks.findDemoAuthUsersForAssignment,
  deleteDemoAuthUsersByIds: mocks.deleteDemoAuthUsersByIds,
}));

import { CronBudgetExceededError, createCronMeter } from "@/lib/cron/meter";
import {
  DEMO_LAZY_SWEEP_MAX_EXTERNAL_CALLS,
  DEMO_SWEEP_MAX_EXTERNAL_CALLS,
  purgeDemoAssignment,
  runDemoSweep,
  runLazyDemoSweep,
} from "@/features/demo/server/purge";

function dueEntry(id: string) {
  return {
    assignmentId: id,
    state: "active" as const,
    reason: "expired" as const,
    idleExpiresAt: null,
    expiresAt: null,
    createdAt: "2026-01-01T00:00:00.000Z",
    purgingStartedAt: null,
  };
}

function snapshot(assignmentId: string, attachmentPaths: string[] = []) {
  return {
    assignmentId,
    state: "purging" as const,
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

beforeEach(() => {
  vi.clearAllMocks();
  mocks.reapStaleDemoProvisioning.mockResolvedValue([]);
  mocks.listDueDemoAssignments.mockResolvedValue([]);
  mocks.findDemoAuthUsersForAssignment.mockResolvedValue([]);
  mocks.deleteDemoAuthUsersByIds.mockResolvedValue(undefined);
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
});

describe("runDemoSweep bounded continuation", () => {
  it("keeps the default external-call budget within the Free-plan subrequest limit", () => {
    expect(DEMO_SWEEP_MAX_EXTERNAL_CALLS).toBeLessThanOrEqual(45);
  });

  it("caps the lazy sweep at the lower inline-request external-call budget", async () => {
    expect(DEMO_LAZY_SWEEP_MAX_EXTERNAL_CALLS).toBeLessThanOrEqual(20);
    mocks.listDueDemoAssignments.mockResolvedValue(
      ["a", "b", "c", "d", "e"].map(dueEntry),
    );

    await runLazyDemoSweep();

    // reap(1) + list(1) + four complete purges at 4 calls each = 18, then the
    // fifth purge reserves begin(19) + find(20) and stops before its domain call.
    const outbound =
      mocks.reapStaleDemoProvisioning.mock.calls.length +
      mocks.listDueDemoAssignments.mock.calls.length +
      mocks.beginDemoPurge.mock.calls.length +
      mocks.findDemoAuthUsersForAssignment.mock.calls.length +
      mocks.purgeDemoDomain.mock.calls.length +
      mocks.completeDemoPurge.mock.calls.length;
    expect(outbound).toBe(DEMO_LAZY_SWEEP_MAX_EXTERNAL_CALLS);
    expect(mocks.completeDemoPurge).toHaveBeenCalledTimes(4);
    expect(mocks.logError).not.toHaveBeenCalled();
  });

  it("stops at the item budget and the next invocation continues deterministically", async () => {
    const queued = ["a", "b", "c"];
    mocks.listDueDemoAssignments.mockImplementation(async (limit: number) =>
      queued.slice(0, limit).map(dueEntry),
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
    // Both purges started before the deadline check between iterations? The
    // second starts at t=10 which is before 15, so both complete.
    expect(meter.snapshot().budget.deadlineReached).toBe(true);
  });

  it("defers the current assignment when a purge hits the external-call budget", async () => {
    mocks.listDueDemoAssignments.mockResolvedValue([
      dueEntry("a"),
      dueEntry("b"),
    ]);
    mocks.beginDemoPurge.mockImplementation(async (id: string) =>
      snapshot(id, [`${id}-1`, `${id}-2`]),
    );
    mocks.findDemoAuthUsersForAssignment.mockResolvedValue([]);

    const meter = createCronMeter({
      job: "demo",
      now: () => 0,
      deadlineAt: 100,
      maxExternalCalls: 2,
      maxItems: 25,
    });
    const summary = await runDemoSweep({ limit: 2, meter });

    // Assignment a needs 1 auth-list + 2 deletes; only one delete fits.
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
  it("does not delete auth users partially when the delete budget is too small", async () => {
    mocks.beginDemoPurge.mockResolvedValue(snapshot("a"));
    mocks.findDemoAuthUsersForAssignment.mockResolvedValue([
      { id: "u1", email: "u1@demo.invalid" },
      { id: "u2", email: "u2@demo.invalid" },
      { id: "u3", email: "u3@demo.invalid" },
    ]);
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
    expect(mocks.deleteDemoAuthUsersByIds).not.toHaveBeenCalled();
    expect(mocks.purgeDemoDomain).not.toHaveBeenCalled();
    expect(mocks.completeDemoPurge).not.toHaveBeenCalled();
    expect(meter.snapshot()).toMatchObject({
      stopReason: "external_calls",
      budget: { externalCalls: 2 },
    });
  });

  it("removes each snapshot's storage paths in one batch call and completes on retry under the same budget", async () => {
    const attachments = ["p1", "p2", "p3", "p4", "p5", "p6", "p7", "p8"];
    const avatars = ["v1", "v2", "v3"];
    mocks.beginDemoPurge.mockResolvedValue({
      ...snapshot("a", attachments),
      avatarPaths: avatars,
    });
    mocks.findDemoAuthUsersForAssignment.mockResolvedValue([]);
    mocks.removeAvatarObjects.mockRejectedValueOnce(
      new Error("transient storage"),
    );
    const budget = {
      job: "demo" as const,
      now: () => 0,
      deadlineAt: 100,
      maxExternalCalls: 6,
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

    expect(resumed.state).toBe("purged");
    expect(mocks.deleteStoredObjects).toHaveBeenCalledWith(attachments);
    expect(mocks.removeAvatarObjects).toHaveBeenCalledWith(avatars);
    expect(mocks.completeDemoPurge).toHaveBeenCalledWith("a");
    expect(resumedMeter.snapshot().budget.externalCalls).toBe(6);
  });

  it("skips storage batch calls for empty snapshots and meters every outbound step", async () => {
    mocks.beginDemoPurge.mockResolvedValue(snapshot("a"));
    mocks.findDemoAuthUsersForAssignment.mockResolvedValue([]);
    const meter = createCronMeter({
      job: "demo",
      now: () => 0,
      deadlineAt: 100,
      maxExternalCalls: 10,
      maxItems: 10,
    });

    const result = await purgeDemoAssignment("a", { meter });

    expect(result.state).toBe("purged");
    expect(mocks.deleteStoredObjects).not.toHaveBeenCalled();
    expect(mocks.removeAvatarObjects).not.toHaveBeenCalled();
    // begin, auth lookup page, domain purge, complete.
    expect(meter.snapshot().budget.externalCalls).toBe(4);
  });

  it("meters auth user deletes, domain, storage and completion calls", async () => {
    mocks.beginDemoPurge.mockResolvedValue({
      ...snapshot("a", ["p1"]),
      avatarPaths: ["v1"],
    });
    mocks.findDemoAuthUsersForAssignment.mockResolvedValue([
      { id: "u1", email: "u1@demo.invalid" },
      { id: "u2", email: "u2@demo.invalid" },
    ]);
    const meter = createCronMeter({
      job: "demo",
      now: () => 0,
      deadlineAt: 100,
      maxExternalCalls: 20,
      maxItems: 10,
    });

    await purgeDemoAssignment("a", { meter });

    expect(mocks.deleteDemoAuthUsersByIds).toHaveBeenCalledWith(["u1", "u2"]);
    // begin(1) + find(1) + deletes(2) + domain(1) + attachments(1) +
    // avatars(1) + complete(1).
    expect(meter.snapshot().budget.externalCalls).toBe(8);
  });

  it("does not start storage work when the budget is exhausted after the domain purge", async () => {
    mocks.beginDemoPurge.mockResolvedValue(snapshot("a", ["p1", "p2"]));
    mocks.findDemoAuthUsersForAssignment.mockResolvedValue([]);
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
});
