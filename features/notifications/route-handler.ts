import { NextResponse } from "next/server";
import { noStoreJson } from "@/lib/http/no-store-json";
import type { AuthMode } from "@/lib/auth/cookies";
import type { VerifiedClaims } from "@/lib/db/with-user-transaction";
import { organizationIdSchema } from "@/features/organizations/schemas";
import {
  getUnreadCountsForClaims,
  listNotificationsForClaims,
} from "./queries";
import {
  listNotificationsInputSchema,
  NOTIFICATIONS_PAGE_SIZE,
} from "./schemas";

// Authenticated reads carry session-refresh cookies, so no response may be
// cached (SPEC §14). The queries themselves run under the caller's RLS.
export const NO_STORE_HEADERS = {
  "Cache-Control": "no-store, max-age=0",
  Pragma: "no-cache",
  Expires: "0",
};

export type NotificationsReadSession =
  | {
      status: "ok";
      claims: VerifiedClaims;
      authorizeOrganizationId?: (organizationId: string) => boolean;
    }
  | { status: "error"; response: NextResponse };

// Shared parsing and reads for the real and demo notification GET routes.
// Session resolution stays in each route so their auth boundaries and logging
// remain explicit.
export async function handleNotificationsRead(
  request: Request,
  options: {
    resolveSession: () => Promise<NotificationsReadSession>;
    mode?: AuthMode;
  },
): Promise<NextResponse> {
  const url = new URL(request.url);
  const resource = url.searchParams.get("resource") ?? "list";
  const session = await options.resolveSession();
  if (session.status === "error") {
    return session.response;
  }
  const { claims } = session;

  if (resource === "counts") {
    const rawOrganization = url.searchParams.get("organizationId");
    let organizationId: string | undefined;
    if (rawOrganization !== null) {
      const parsed = organizationIdSchema.safeParse(rawOrganization);
      if (!parsed.success) {
        return noStoreJson({ error: "invalid_request" }, 400, NO_STORE_HEADERS);
      }
      if (
        session.authorizeOrganizationId &&
        !session.authorizeOrganizationId(parsed.data)
      ) {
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
  const limit = rawLimit === null ? NOTIFICATIONS_PAGE_SIZE : Number(rawLimit);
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

  const notifications =
    options.mode === "demo"
      ? await listNotificationsForClaims(claims, parsed.data, "demo")
      : await listNotificationsForClaims(claims, parsed.data);
  return noStoreJson(notifications, 200, NO_STORE_HEADERS);
}
