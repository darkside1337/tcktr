import { NextResponse } from "next/server";
import { getDemoSession } from "@/lib/auth/server";
import { isDemoEnabled } from "@/lib/demo/config";
import { noStoreJson } from "@/lib/http/no-store-json";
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

const NO_STORE_HEADERS = {
  "Cache-Control": "no-store, max-age=0",
  Pragma: "no-cache",
  Expires: "0",
};

export async function GET(request: Request): Promise<NextResponse> {
  if (!isDemoEnabled()) {
    return noStoreJson({ error: "not_found" }, 404, NO_STORE_HEADERS);
  }
  const url = new URL(request.url);
  const resource = url.searchParams.get("resource") ?? "list";

  try {
    // Demo namespace only: reads the demo-named cookie and requires an active
    // demo identity. Never falls back to the real cookie.
    const session = await getDemoSession();
    if (session.status !== "active") {
      return noStoreJson(
        {
          error:
            session.status === "rejected" ? "forbidden" : "unauthenticated",
        },
        session.status === "rejected" ? 403 : 401,
        NO_STORE_HEADERS,
      );
    }
    const claims = session.claims;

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
        if (parsed.data !== session.identity.organizationId) {
          return noStoreJson({ error: "forbidden" }, 403, NO_STORE_HEADERS);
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
      await listNotificationsForClaims(claims, parsed.data, "demo"),
      200,
      NO_STORE_HEADERS,
    );
  } catch (error) {
    await logError("api.demo.notifications.failed", error, {
      route: "/demo/api/notifications",
    });
    return noStoreJson({ error: "internal_error" }, 500, NO_STORE_HEADERS);
  }
}
