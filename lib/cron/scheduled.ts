import "server-only";
import { timingSafeEqual } from "node:crypto";
import { runAttachmentCleanup } from "@/features/attachments/maintenance";
import { runDemoSweep } from "@/features/demo/server/purge";
import { logError } from "@/lib/observability/logger";
import {
  createCronMeter,
  type CronMeter,
  type CronMeterOptions,
  type CronMeterSnapshot,
} from "./meter";

export {
  createCronMeter,
  CronBudgetError,
  CronBudgetExceededError,
  type CronBudgetExceededReason,
  type CronMeter,
  type CronMeterOptions,
  type CronMeterSnapshot,
  type CronStopReason,
} from "./meter";

export type CronJobName = "attachments" | "demo";

export const ATTACHMENT_CRON_BUDGET = {
  budgetMs: 50_000,
  maxExternalCalls: 45,
  maxItems: 5_000,
} as const;

export const DEMO_CRON_BUDGET = {
  budgetMs: 25_000,
  maxExternalCalls: 45,
  maxItems: 25,
} as const;

export type DispatchScheduledCronOptions = {
  request?: Request;
  authorization?: string | null;
  secret?: string | null;
  env?: { CRON_SECRET?: string | null };
  now?: () => number;
  budgetMs?: number;
  deadlineAt?: number;
  maxExternalCalls?: number;
  maxItems?: number;
  demoLimit?: number;
};

export type CronDispatchResponse = Response & {
  readonly metrics: CronMeterSnapshot | null;
};

const NO_STORE = { "Cache-Control": "no-store" } as const;

function isAuthorized(
  authorization: string | null | undefined,
  secret: string | null | undefined,
): boolean {
  if (!secret || !authorization) {
    return false;
  }
  const expected = `Bearer ${secret}`;
  const actualBytes = Buffer.from(authorization);
  const expectedBytes = Buffer.from(expected);
  if (actualBytes.length !== expectedBytes.length) {
    return false;
  }
  return timingSafeEqual(actualBytes, expectedBytes);
}

function resolveSecret(
  options: DispatchScheduledCronOptions,
): string | null | undefined {
  if (options.secret !== undefined) return options.secret;
  if (options.env && "CRON_SECRET" in options.env) {
    return options.env.CRON_SECRET;
  }
  return process.env.CRON_SECRET;
}

function withMetrics(
  response: Response,
  metrics: CronMeterSnapshot | null,
): CronDispatchResponse {
  Object.defineProperty(response, "metrics", {
    value: metrics,
    enumerable: false,
  });
  return response as CronDispatchResponse;
}

function unauthorized(): CronDispatchResponse {
  return withMetrics(
    new Response(null, { status: 401, headers: { ...NO_STORE } }),
    null,
  );
}

function failed(
  job: CronJobName,
  metrics: CronMeterSnapshot,
): CronDispatchResponse {
  const body =
    job === "attachments"
      ? { error: "Attachment cleanup failed" }
      : { error: "Demo cleanup failed" };
  return withMetrics(
    Response.json(body, { status: 500, headers: { ...NO_STORE } }),
    metrics,
  );
}

function budgetDefaults(job: CronJobName) {
  return job === "attachments" ? ATTACHMENT_CRON_BUDGET : DEMO_CRON_BUDGET;
}

export async function dispatchScheduledCron(
  job: CronJobName,
  options: DispatchScheduledCronOptions = {},
): Promise<CronDispatchResponse> {
  const authorization = options.request
    ? options.request.headers.get("authorization")
    : (options.authorization ?? null);
  if (!isAuthorized(authorization, resolveSecret(options))) {
    return unauthorized();
  }

  if (job !== "attachments" && job !== "demo") {
    await logError("api.cron.failed", new Error("Unknown cron job"), {
      route: "/api/cron",
    });
    return withMetrics(
      Response.json(
        { error: "Cron job failed" },
        { status: 500, headers: { ...NO_STORE } },
      ),
      null,
    );
  }

  const defaults = budgetDefaults(job);
  let meter: CronMeter | null = null;
  try {
    const meterOptions: CronMeterOptions = {
      job,
      now: options.now,
      budgetMs: options.budgetMs ?? defaults.budgetMs,
      deadlineAt: options.deadlineAt,
      maxExternalCalls: options.maxExternalCalls ?? defaults.maxExternalCalls,
      maxItems: options.maxItems ?? defaults.maxItems,
    };
    meter = createCronMeter(meterOptions);

    if (job === "attachments") {
      const summary = await runAttachmentCleanup(undefined, { meter });
      const { metrics: _metrics, ...body } = summary as typeof summary & {
        metrics?: unknown;
      };
      return withMetrics(
        Response.json(body, { status: 200, headers: { ...NO_STORE } }),
        meter.snapshot(),
      );
    }

    const summary = await runDemoSweep({
      meter,
      ...(options.demoLimit !== undefined ? { limit: options.demoLimit } : {}),
    });
    return withMetrics(
      Response.json(summary, { status: 200, headers: { ...NO_STORE } }),
      meter.snapshot(),
    );
  } catch (error) {
    const route =
      job === "attachments" ? "/api/cron/attachments" : "/api/cron/demo";
    const event =
      job === "attachments"
        ? "api.cron.attachments.failed"
        : "api.cron.demo.failed";
    await logError(event, error, { route });
    const fallbackMeter =
      meter ??
      createCronMeter({
        job,
        now: options.now,
        budgetMs: options.budgetMs ?? defaults.budgetMs,
        deadlineAt: options.deadlineAt,
        maxExternalCalls: options.maxExternalCalls ?? defaults.maxExternalCalls,
        maxItems: options.maxItems ?? defaults.maxItems,
      });
    return failed(job, fallbackMeter.snapshot());
  }
}
