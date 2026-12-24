import { NextResponse } from "next/server";
import { z } from "zod";
import { getVerifiedClaims } from "@/lib/auth/server";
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
  try {
    const { userId } = await params;
    if (!z.uuid().safeParse(userId).success) {
      return notFoundResponse();
    }
    const verifiedClaims = await getVerifiedClaims();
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
    await logError("api.avatars.failed", error, {
      route: "/api/avatars/[userId]",
    });
    return notFoundResponse();
  }
}
