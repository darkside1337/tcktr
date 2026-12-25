import { timingSafeEqual } from "node:crypto";
import { NextResponse } from "next/server";
import { runDemoSweep } from "@/features/demo/server/purge";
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
    return new NextResponse(null, {
      status: 401,
      headers: { "Cache-Control": "no-store" },
    });
  }
  try {
    const summary = await runDemoSweep();
    return NextResponse.json(summary, {
      headers: { "Cache-Control": "no-store" },
    });
  } catch (error) {
    await logError("api.cron.demo.failed", error, {
      route: "/api/cron/demo",
    });
    return NextResponse.json(
      { error: "Demo cleanup failed" },
      { status: 500, headers: { "Cache-Control": "no-store" } },
    );
  }
}
