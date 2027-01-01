import { NextResponse } from "next/server";
import { getDemoSession } from "@/lib/auth/server";
import { isDemoEnabled } from "@/lib/demo/config";
import { noStoreJson } from "@/lib/http/no-store-json";
import { logError } from "@/lib/observability/logger";
import {
  handleNotificationsRead,
  NO_STORE_HEADERS,
} from "@/features/notifications/route-handler";

export const dynamic = "force-dynamic";

export async function GET(request: Request): Promise<NextResponse> {
  if (!isDemoEnabled()) {
    return noStoreJson({ error: "not_found" }, 404, NO_STORE_HEADERS);
  }

  try {
    return await handleNotificationsRead(request, {
      mode: "demo",
      resolveSession: async () => {
        // Demo namespace only: reads the demo-named cookie and requires an
        // active demo identity. Never falls back to the real cookie.
        const session = await getDemoSession();
        if (session.status !== "active") {
          return {
            status: "error",
            response: noStoreJson(
              {
                error:
                  session.status === "rejected"
                    ? "forbidden"
                    : "unauthenticated",
              },
              session.status === "rejected" ? 403 : 401,
              NO_STORE_HEADERS,
            ),
          };
        }
        const organizationId = session.identity.organizationId;
        return {
          status: "ok",
          claims: session.claims,
          authorizeOrganizationId: (candidate: string) =>
            candidate === organizationId,
        };
      },
    });
  } catch (error) {
    await logError("api.demo.notifications.failed", error, {
      route: "/demo/api/notifications",
    });
    return noStoreJson({ error: "internal_error" }, 500, NO_STORE_HEADERS);
  }
}
