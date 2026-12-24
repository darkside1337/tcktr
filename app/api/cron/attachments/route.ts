import { timingSafeEqual } from "node:crypto";
import { NextResponse } from "next/server";
import { runAttachmentCleanup } from "@/features/attachments/maintenance";
import { logError } from "@/lib/observability/logger";

export const dynamic = "force-dynamic";
// The cleanup job enforces its own 50 s budget; leave headroom for the response.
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
    const summary = await runAttachmentCleanup();
    return NextResponse.json(summary, {
      headers: { "Cache-Control": "no-store" },
    });
  } catch (error) {
    await logError("api.cron.attachments.failed", error, {
      route: "/api/cron/attachments",
    });
    return NextResponse.json(
      { error: "Attachment cleanup failed" },
      { status: 500, headers: { "Cache-Control": "no-store" } },
    );
  }
}
