import { describe, expect, it } from "vitest";
import { createCronMeter, CronBudgetError } from "@/lib/cron/scheduled";

describe("createCronMeter", () => {
  it("tracks the wall deadline from the provided clock", () => {
    let time = 1_000;
    const meter = createCronMeter({
      job: "demo",
      now: () => time,
      budgetMs: 100,
      maxExternalCalls: 2,
      maxItems: 3,
    });

    expect(meter.startedAt).toBe(1_000);
    expect(meter.deadlineAt).toBe(1_100);
    expect(meter.remainingMs()).toBe(100);
    expect(meter.isExpired()).toBe(false);

    time = 1_099;
    expect(meter.remainingMs()).toBe(1);
    expect(meter.isExpired()).toBe(false);

    time = 1_100;
    expect(meter.remainingMs()).toBe(0);
    expect(meter.isExpired()).toBe(true);
    expect(meter.snapshot().stopReason).toBe("deadline");
    expect(meter.snapshot().budget.deadlineReached).toBe(true);
  });

  it("enforces external-call and item budgets atomically", () => {
    const meter = createCronMeter({
      job: "attachments",
      now: () => 0,
      budgetMs: 50,
      maxExternalCalls: 2,
      maxItems: 3,
    });

    expect(meter.tryExternalCall()).toBe(true);
    expect(meter.tryExternalCalls(1)).toBe(true);
    expect(meter.tryExternalCall()).toBe(false);
    expect(meter.snapshot().budget.externalCalls).toBe(2);
    expect(meter.snapshot().stopReason).toBe("external_calls");

    const items = createCronMeter({
      job: "demo",
      now: () => 0,
      budgetMs: 50,
      maxExternalCalls: 5,
      maxItems: 3,
    });
    expect(items.tryItems(2)).toBe(true);
    expect(items.tryItems(2)).toBe(false);
    expect(items.tryItems(1)).toBe(true);
    expect(items.tryItems(1)).toBe(false);
    expect(items.snapshot().budget.items).toBe(3);
    expect(items.snapshot().stopReason).toBe("items");
  });

  it("reports processed, failed and remaining metrics", () => {
    const meter = createCronMeter({
      job: "demo",
      now: () => 10,
      budgetMs: 50,
      maxExternalCalls: 5,
      maxItems: 10,
    });
    meter.recordProcessed(2);
    meter.recordFailed(1);
    meter.setRemaining(null, false, 4);
    meter.stop("batch_limit");

    expect(meter.snapshot()).toMatchObject({
      job: "demo",
      processed: 2,
      failed: 1,
      remaining: null,
      remainingKnown: false,
      remainingAtLeast: 4,
      stopReason: "batch_limit",
      budget: {
        wallMs: 50,
        maxExternalCalls: 5,
        externalCalls: 0,
        maxItems: 10,
        items: 0,
      },
    });
  });

  it("keeps the first stop reason and fails closed on invalid budgets", () => {
    const meter = createCronMeter({
      job: "demo",
      now: () => 0,
      budgetMs: 50,
      maxExternalCalls: 1,
      maxItems: 1,
    });
    meter.stop("deadline");
    meter.stop("items");
    expect(meter.snapshot().stopReason).toBe("deadline");
    expect(meter.tryExternalCall()).toBe(false);
    expect(meter.tryItems(1)).toBe(false);

    expect(() =>
      createCronMeter({
        job: "demo",
        budgetMs: Number.NaN,
        maxExternalCalls: 1,
        maxItems: 1,
      }),
    ).toThrow(CronBudgetError);
    expect(() =>
      createCronMeter({
        job: "demo",
        budgetMs: 1,
        maxExternalCalls: -1,
        maxItems: 1,
      }),
    ).toThrow(CronBudgetError);
    expect(() =>
      createCronMeter({
        job: "demo",
        budgetMs: 1,
        maxExternalCalls: 1,
        maxItems: 1.5,
      }),
    ).toThrow(CronBudgetError);
  });
});
