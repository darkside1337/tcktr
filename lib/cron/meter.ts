import "server-only";

export type CronStopReason =
  | "none"
  | "deadline"
  | "external_calls"
  | "items"
  | "batch_limit"
  | "completed";

export type CronBudgetExceededReason = "deadline" | "external_calls" | "items";

export class CronBudgetError extends RangeError {
  constructor(message: string) {
    super(message);
    this.name = "CronBudgetError";
  }
}

export class CronBudgetExceededError extends Error {
  readonly reason: CronBudgetExceededReason;

  constructor(reason: CronBudgetExceededReason) {
    super(`Cron budget exceeded: ${reason}`);
    this.name = "CronBudgetExceededError";
    this.reason = reason;
  }
}

export type CronMeterOptions = {
  job?: string;
  now?: () => number;
  budgetMs?: number;
  deadlineAt?: number;
  maxExternalCalls?: number;
  maxItems?: number;
};

export type CronMeterSnapshot = {
  job: string;
  startedAt: number;
  deadlineAt: number;
  elapsedMs: number;
  remainingMs: number;
  processed: number;
  failed: number;
  remaining: number | null;
  remainingKnown: boolean;
  remainingAtLeast?: number;
  stopReason: CronStopReason;
  budget: {
    wallMs: number;
    deadlineReached: boolean;
    maxExternalCalls: number;
    externalCalls: number;
    remainingExternalCalls: number;
    externalCallsExhausted: boolean;
    maxItems: number;
    items: number;
    remainingItems: number;
    itemsExhausted: boolean;
  };
};

export type CronMeter = {
  readonly job: string;
  readonly startedAt: number;
  readonly deadlineAt: number;
  readonly maxExternalCalls: number;
  readonly maxItems: number;
  now(): number;
  elapsedMs(): number;
  remainingMs(): number;
  isExpired(): boolean;
  isExhausted(): boolean;
  remainingExternalCalls(): number;
  remainingItems(): number;
  tryExternalCall(): boolean;
  tryExternalCalls(count: number): boolean;
  tryItems(count?: number): boolean;
  recordProcessed(count?: number): void;
  recordFailed(count?: number): void;
  setRemaining(count: number | null, known?: boolean, atLeast?: number): void;
  stop(reason: CronStopReason): void;
  snapshot(): CronMeterSnapshot;
};

const DEFAULT_BUDGET_MS = 50_000;
const DEFAULT_MAX_EXTERNAL_CALLS = 500;
const DEFAULT_MAX_ITEMS = 5_000;

function requireFiniteNumber(name: string, value: number): number {
  if (typeof value !== "number" || !Number.isFinite(value)) {
    throw new CronBudgetError(`Invalid cron budget: ${name}`);
  }
  return value;
}

function requireNonNegativeInteger(name: string, value: number): number {
  if (
    typeof value !== "number" ||
    !Number.isFinite(value) ||
    !Number.isInteger(value) ||
    value < 0
  ) {
    // Fail closed rather than silently running without a bound.
    throw new CronBudgetError(`Invalid cron budget: ${name}`);
  }
  return value;
}

export function createCronMeter(options: CronMeterOptions = {}): CronMeter {
  const now = options.now ?? Date.now;
  const startedAt = now();
  requireFiniteNumber("startedAt", startedAt);

  const budgetMs = requireFiniteNumber(
    "budgetMs",
    options.budgetMs ?? DEFAULT_BUDGET_MS,
  );
  if (budgetMs < 0) {
    throw new CronBudgetError("Invalid cron budget: budgetMs");
  }
  const deadlineAt =
    options.deadlineAt === undefined
      ? startedAt + budgetMs
      : requireFiniteNumber("deadlineAt", options.deadlineAt);
  const maxExternalCalls = requireNonNegativeInteger(
    "maxExternalCalls",
    options.maxExternalCalls ?? DEFAULT_MAX_EXTERNAL_CALLS,
  );
  const maxItems = requireNonNegativeInteger(
    "maxItems",
    options.maxItems ?? DEFAULT_MAX_ITEMS,
  );

  let externalCalls = 0;
  let items = 0;
  let processed = 0;
  let failed = 0;
  let remaining: number | null = null;
  let remainingKnown = false;
  let remainingAtLeast: number | undefined;
  let stopReason: CronStopReason = "none";

  const stop = (reason: CronStopReason) => {
    if (stopReason === "none") {
      stopReason = reason;
    }
  };

  const syncDeadline = () => {
    if (now() >= deadlineAt) {
      stop("deadline");
    }
  };

  const isExpired = () => {
    const expired = now() >= deadlineAt;
    if (expired) stop("deadline");
    return expired;
  };

  const refreshStopForCounts = () => {
    syncDeadline();
    if (externalCalls >= maxExternalCalls) stop("external_calls");
    if (items >= maxItems) stop("items");
  };

  const isExhausted = () => {
    refreshStopForCounts();
    return stopReason !== "none";
  };

  const remainingExternalCalls = () =>
    Math.max(0, maxExternalCalls - externalCalls);
  const remainingItems = () => Math.max(0, maxItems - items);

  const tryExternalCalls = (count: number) => {
    requireNonNegativeInteger("externalCalls", count);
    if (stopReason !== "none") return false;
    refreshStopForCounts();
    if (stopReason !== "none") return false;
    if (count > maxExternalCalls - externalCalls) {
      if (externalCalls >= maxExternalCalls) stop("external_calls");
      return false;
    }
    externalCalls += count;
    if (externalCalls >= maxExternalCalls) stop("external_calls");
    return true;
  };

  const tryExternalCall = () => tryExternalCalls(1);

  const tryItems = (count = 1) => {
    if (
      typeof count !== "number" ||
      !Number.isFinite(count) ||
      !Number.isInteger(count) ||
      count < 1
    ) {
      throw new CronBudgetError("Invalid cron budget: item count");
    }
    if (stopReason !== "none") return false;
    refreshStopForCounts();
    if (stopReason !== "none") return false;
    if (count > maxItems - items) {
      if (items >= maxItems) stop("items");
      return false;
    }
    items += count;
    if (items >= maxItems) stop("items");
    return true;
  };

  const requireCount = (name: string, count: number) =>
    requireNonNegativeInteger(name, count);

  const meter: CronMeter = {
    job: options.job ?? "cron",
    startedAt,
    deadlineAt,
    maxExternalCalls,
    maxItems,
    now,
    elapsedMs: () => Math.max(0, now() - startedAt),
    remainingMs: () => Math.max(0, deadlineAt - now()),
    isExpired,
    isExhausted,
    remainingExternalCalls,
    remainingItems,
    tryExternalCall,
    tryExternalCalls,
    tryItems,
    recordProcessed(count = 1) {
      processed += requireCount("processed", count);
    },
    recordFailed(count = 1) {
      failed += requireCount("failed", count);
    },
    setRemaining(count, known = count !== null, atLeast) {
      if (count !== null) {
        remaining = requireCount("remaining", count);
        remainingKnown = known;
      } else {
        remaining = null;
        remainingKnown = false;
      }
      if (atLeast !== undefined) {
        remainingAtLeast = requireCount("remainingAtLeast", atLeast);
      } else {
        remainingAtLeast = undefined;
      }
    },
    stop,
    snapshot() {
      refreshStopForCounts();
      return {
        job: options.job ?? "cron",
        startedAt,
        deadlineAt,
        elapsedMs: Math.max(0, now() - startedAt),
        remainingMs: Math.max(0, deadlineAt - now()),
        processed,
        failed,
        remaining,
        remainingKnown,
        ...(remainingAtLeast !== undefined ? { remainingAtLeast } : {}),
        stopReason,
        budget: {
          wallMs: Math.max(0, deadlineAt - startedAt),
          deadlineReached: stopReason === "deadline" || now() >= deadlineAt,
          maxExternalCalls,
          externalCalls,
          remainingExternalCalls: remainingExternalCalls(),
          externalCallsExhausted:
            stopReason === "external_calls" ||
            externalCalls >= maxExternalCalls,
          maxItems,
          items,
          remainingItems: remainingItems(),
          itemsExhausted: stopReason === "items" || items >= maxItems,
        },
      };
    },
  };

  return meter;
}
