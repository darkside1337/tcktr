import { dispatchScheduledCron } from "@/lib/cron/scheduled";

export const dynamic = "force-dynamic";
// The sweep stays bounded and leaves headroom for the response.
export const maxDuration = 60;

export async function GET(request: Request) {
  return dispatchScheduledCron("demo", { request });
}
