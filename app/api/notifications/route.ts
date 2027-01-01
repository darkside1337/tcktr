import { NextResponse } from "next/server";
import { requireRealSession } from "@/lib/auth/server";
import { noStoreJson } from "@/lib/http/no-store-json";
import { UnauthenticatedError } from "@/lib/observability/errors";
import { logError } from "@/lib/observability/logger";
import {
  handleNotificationsRead,
  NO_STORE_HEADERS,
} from "@/features/notifications/route-handler";

export const dynamic = "force-dynamic";

// The bell's read path. RSC seeds the unread count; this GET serves the list and
// the count re-queries, so refreshes are plain parallel HTTP reads instead of
// serialized Server Actions. Authorization is unchanged: the request-cookied
// Supabase session, then active membership + ticket visibility under RLS.
export async function GET(request: Request): Promise<NextResponse> {
  try {
    return await handleNotificationsRead(request, {
      resolveSession: async () => {
        const { claims } = await requireRealSession();
        return { status: "ok", claims };
      },
    });
  } catch (error) {
    if (error instanceof UnauthenticatedError) {
      return noStoreJson({ error: "unauthenticated" }, 401, NO_STORE_HEADERS);
    }
    await logError("api.notifications.failed", error, {
      route: "/api/notifications",
    });
    return noStoreJson({ error: "internal_error" }, 500, NO_STORE_HEADERS);
  }
}
