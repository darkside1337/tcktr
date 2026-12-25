import { timingSafeEqual } from "node:crypto";
import { runDemoSweep } from "@/features/demo/server/purge";
import { demoEmpty, demoJson } from "@/features/demo/server/route";
import { logError } from "@/lib/observability/logger";

export const dynamic = "force-dynamic";
// The sweep stays bounded and leaves headroom for the response.
export const maxDuration = 60;

function isAuthorized(request: Request): boolean {
  const secret = process.env.CRON_SECRET;
  const header = request.headers.get("authorization");
  if (!secret || !header) {
    return false;
  }
  const expected = `Bearer ${secret}`;
  const actualBytes = Buffer.from(header);
  const expectedBytes = Buffer.from(expected);
  if (actualBytes.length !== expectedBytes.length) {
    return false;
  }
  return timingSafeEqual(actualBytes, expectedBytes);
}

export async function GET(request: Request) {
  if (!isAuthorized(request)) {
    return demoEmpty(401);
  }
  try {
    const summary = await runDemoSweep();
    return demoJson(200, summary);
  } catch (error) {
    await logError("api.cron.demo.failed", error, {
      route: "/api/cron/demo",
    });
    return demoJson(500, { error: "Demo cleanup failed" });
  }
}
