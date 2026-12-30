import { NextResponse } from "next/server";
import { requireRealSession } from "@/lib/auth/server";
import { noStoreJson } from "@/lib/http/no-store-json";
import { UnauthenticatedError } from "@/lib/observability/errors";
import { logError } from "@/lib/observability/logger";
import { organizationIdSchema } from "@/features/organizations/schemas";
import {
  getUnreadCountsForClaims,
  listNotificationsForClaims,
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

// The bell's read path. RSC seeds the unread count; this GET serves the list and
// the count re-queries, so refreshes are plain parallel HTTP reads instead of
// serialized Server Actions. Authorization is unchanged: the request-cookied
// Supabase session, then active membership + ticket visibility under RLS.
export async function GET(request: Request): Promise<NextResponse> {
  const url = new URL(request.url);
  const resource = url.searchParams.get("resource") ?? "list";

  try {
    const { claims } = await requireRealSession();

    if (resource === "counts") {
      const rawOrganization = url.searchParams.get("organizationId");
      let organizationId: string | undefined;
      if (rawOrganization !== null) {
        const parsed = organizationIdSchema.safeParse(rawOrganization);
        if (!parsed.success) {
          return noStoreJson(
            { error: "invalid_request" },
            400,
            NO_STORE_HEADERS,
          );
        }
        organizationId = parsed.data;
      }
      return noStoreJson(
        await getUnreadCountsForClaims(claims, organizationId),
        200,
        NO_STORE_HEADERS,
      );
    }

    if (resource !== "list") {
      return noStoreJson({ error: "invalid_request" }, 400, NO_STORE_HEADERS);
    }

    const rawLimit = url.searchParams.get("limit");
    const limit =
      rawLimit === null ? NOTIFICATIONS_PAGE_SIZE : Number(rawLimit);
    const beforeCreatedAt = url.searchParams.get("beforeCreatedAt");
    const beforeId = url.searchParams.get("beforeId");
    // A cursor is both halves or neither: a partial one would silently restart
    // from the newest row.
    if ((beforeCreatedAt === null) !== (beforeId === null)) {
      return noStoreJson({ error: "invalid_request" }, 400, NO_STORE_HEADERS);
    }
    const parsed = listNotificationsInputSchema.safeParse({
      limit,
      before:
        beforeCreatedAt === null || beforeId === null
          ? undefined
          : { createdAt: beforeCreatedAt, id: beforeId },
    });
    if (!parsed.success) {
      return noStoreJson({ error: "invalid_request" }, 400, NO_STORE_HEADERS);
    }

    return noStoreJson(
      await listNotificationsForClaims(claims, parsed.data),
      200,
      NO_STORE_HEADERS,
    );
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
