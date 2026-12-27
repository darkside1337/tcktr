import { dispatchScheduledCron } from "@/lib/cron/scheduled";

export const dynamic = "force-dynamic";
// The cleanup job enforces its own 50 s budget; leave headroom for the response.
export const maxDuration = 60;

export async function GET(request: Request) {
  return dispatchScheduledCron("attachments", { request });
}
