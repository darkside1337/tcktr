import handler from "vinext/server/fetch-handler";
import { dispatchScheduledCron, type CronJobName } from "@/lib/cron/scheduled";
import { logError } from "@/lib/observability/logger";
import { withWorkerDatabaseRequest } from "@/lib/db/request-client";

const CRON_JOBS: Record<string, CronJobName> = {
  "0 3 * * *": "attachments",
  "*/10 * * * *": "demo",
};

function jobForCron(cron: string): CronJobName | undefined {
  return CRON_JOBS[cron];
}

export default {
  async fetch(
    request: Request,
    env: Env,
    ctx: ExecutionContext,
  ): Promise<Response> {
    return withWorkerDatabaseRequest(env.HYPERDRIVE.connectionString, () =>
      handler.fetch(request, env, ctx),
    );
  },

  async scheduled(
    controller: ScheduledController,
    env: Env,
    _ctx: ExecutionContext,
  ): Promise<void> {
    const job = jobForCron(controller.cron);
    if (!job) {
      await logError(
        "worker.cron.unknown",
        new Error("Unsupported cron schedule"),
        { route: "/worker/scheduled" },
      );
      return;
    }

    await withWorkerDatabaseRequest(
      env.HYPERDRIVE.connectionString,
      async () => {
        const response = await dispatchScheduledCron(job, {
          authorization: env.CRON_SECRET ? `Bearer ${env.CRON_SECRET}` : null,
          env: { CRON_SECRET: env.CRON_SECRET },
        });
        await response.text();
        if (!response.ok) {
          const error = new Error(
            `Scheduled ${job} cron returned ${response.status}`,
          );
          await logError("worker.cron.failed", error, {
            route: `/api/cron/${job}`,
          });
          throw error;
        }
      },
    );
  },
} satisfies ExportedHandler<Env>;
