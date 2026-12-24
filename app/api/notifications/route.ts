import { NextResponse } from "next/server";
import { requireUser } from "@/lib/auth/server";
import { UnauthenticatedError } from "@/lib/observability/errors";
import { logError } from "@/lib/observability/logger";
import { organizationIdSchema } from "@/features/organizations/schemas";
import {
  getUnreadCounts,
  listNotifications,
} from "@/features/notifications/queries";
import {
  listNotificationsInputSchema,
  NOTIFICATIONS_PAGE_SIZE,
} from "@/features/notifications/schemas";

export const dynamic = "force-dynamic";

// Authenticated reads carry session-refresh cookies, so no response may be
// cached (SPEC §14). The queries themselves run under the caller's RLS.
const NO_STORE_HEADERS = {
  "Cache-Control": "no-store, max-age=0",
  Pragma: "no-cache",
  Expires: "0",
};

function json(body: unknown, status = 200): NextResponse {
  return NextResponse.json(body, { status, headers: NO_STORE_HEADERS });
}

// The bell's read path. RSC seeds the unread count; this GET serves the list and
// the count re-queries, so refreshes are plain parallel HTTP reads instead of
// serialized Server Actions. Authorization is unchanged: the request-cookied
// Supabase session, then active membership + ticket visibility under RLS.
export async function GET(request: Request): Promise<NextResponse> {
  const url = new URL(request.url);
  const resource = url.searchParams.get("resource") ?? "list";

  try {
    await requireUser();

    if (resource === "counts") {
      const rawOrganization = url.searchParams.get("organizationId");
      let organizationId: string | undefined;
      if (rawOrganization !== null) {
        const parsed = organizationIdSchema.safeParse(rawOrganization);
        if (!parsed.success) {
          return json({ error: "invalid_request" }, 400);
        }
        organizationId = parsed.data;
      }
      return json(await getUnreadCounts(organizationId));
    }

    if (resource !== "list") {
      return json({ error: "invalid_request" }, 400);
    }

    const rawLimit = url.searchParams.get("limit");
    const limit =
      rawLimit === null ? NOTIFICATIONS_PAGE_SIZE : Number(rawLimit);
    const beforeCreatedAt = url.searchParams.get("beforeCreatedAt");
    const beforeId = url.searchParams.get("beforeId");
    // A cursor is both halves or neither: a partial one would silently restart
    // from the newest row.
    if ((beforeCreatedAt === null) !== (beforeId === null)) {
      return json({ error: "invalid_request" }, 400);
    }
    const parsed = listNotificationsInputSchema.safeParse({
      limit,
      before:
        beforeCreatedAt === null || beforeId === null
          ? undefined
          : { createdAt: beforeCreatedAt, id: beforeId },
    });
    if (!parsed.success) {
      return json({ error: "invalid_request" }, 400);
    }

    return json(await listNotifications(parsed.data));
  } catch (error) {
    if (error instanceof UnauthenticatedError) {
      return json({ error: "unauthenticated" }, 401);
    }
    await logError("api.notifications.failed", error, {
      route: "/api/notifications",
    });
    return json({ error: "internal_error" }, 500);
  }
}
