import { NextResponse } from "next/server";
import { z } from "zod";
import { getDemoVerifiedClaims } from "@/lib/auth/server";
import { isDemoEnabled } from "@/lib/demo/config";
import { getVisibleAvatarPathForClaims } from "@/features/account/queries";
import { createAvatarSignedUrl } from "@/lib/storage";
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
  { params }: { params: Promise<{ userId: string }> },
) {
  if (!isDemoEnabled()) {
    return notFoundResponse();
  }
  try {
    const { userId } = await params;
    if (!z.uuid().safeParse(userId).success) {
      return notFoundResponse();
    }
    const verifiedClaims = await getDemoVerifiedClaims();
    if (!verifiedClaims) {
      return notFoundResponse();
    }
    const avatarPath = await getVisibleAvatarPathForClaims(
      verifiedClaims,
      userId,
    );
    if (!avatarPath) {
      return notFoundResponse();
    }
    const signedUrl = await createAvatarSignedUrl(avatarPath);
    return NextResponse.redirect(signedUrl, {
      status: 302,
      headers: { "Cache-Control": "private, no-store" },
    });
  } catch (error) {
    await logError("api.demo.avatars.failed", error, {
      route: "/demo/api/avatars/[userId]",
    });
    return notFoundResponse();
  }
}
