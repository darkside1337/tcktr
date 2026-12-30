import { NextResponse } from "next/server";
import { z } from "zod";
import { getDemoVerifiedClaims } from "@/lib/auth/server";
import { isDemoEnabled } from "@/lib/demo/config";
import { getAttachmentDownload } from "@/features/attachments/queries";
import { logError } from "@/lib/observability/logger";

export const dynamic = "force-dynamic";

function notFoundResponse() {
  return new NextResponse(null, {
    status: 404,
    headers: { "Cache-Control": "no-store" },
  });
}

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ attachmentId: string }> },
) {
  if (!isDemoEnabled()) {
    return notFoundResponse();
  }
  try {
    const { attachmentId } = await params;
    if (!z.uuid().safeParse(attachmentId).success) {
      return notFoundResponse();
    }
    const verifiedClaims = await getDemoVerifiedClaims();
    if (!verifiedClaims) {
      return notFoundResponse();
    }
    const download = await getAttachmentDownload(verifiedClaims, attachmentId);
    if (!download) {
      return notFoundResponse();
    }
    return NextResponse.redirect(download.signedUrl, {
      status: 302,
      headers: { "Cache-Control": "no-store" },
    });
  } catch (error) {
    await logError("api.demo.attachments.download.failed", error, {
      route: "/demo/api/attachments/[attachmentId]/download",
    });
    return notFoundResponse();
  }
}
