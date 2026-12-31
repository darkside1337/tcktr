"use server";

import {
  requireDemoActionSession,
  requireRealActionSession,
  assertDemoOrganizationId,
} from "@/lib/auth/action-session";
import {
  ForbiddenError,
  UnauthenticatedError,
} from "@/lib/observability/errors";
import { organizationIdSchema } from "@/features/organizations/schemas";
import {
  getNotificationOrganizationIdForClaims,
  markAllNotificationsReadForClaims,
  markNotificationReadForClaims,
} from "./mutations";
import { notificationIdSchema } from "./schemas";

export type MarkNotificationReadActionResult =
  | { status: "ok"; changed: boolean }
  | { status: "unauthenticated" }
  | { status: "forbidden" };

export type MarkAllNotificationsReadActionResult =
  | { status: "ok"; marked: number }
  | { status: "unauthenticated" }
  | { status: "forbidden" };

// Input is parsed before any session lookup. Missing/denied sessions return a
// serializable result so the client can show the session notice; thrown
// Server Action errors lose their class/digest across the boundary.
async function resolveSession(
  mode: "real" | "demo",
): Promise<"ok" | "unauthenticated" | "forbidden"> {
  try {
    if (mode === "demo") {
      await requireDemoActionSession();
    } else {
      await requireRealActionSession();
    }
    return "ok";
  } catch (error) {
    if (error instanceof UnauthenticatedError) {
      return "unauthenticated";
    }
    if (error instanceof ForbiddenError) {
      return "forbidden";
    }
    throw error;
  }
}

async function markOne(mode: "real" | "demo", id: string) {
  const parsed = notificationIdSchema.safeParse(id);
  if (!parsed.success) {
    return { status: "ok", changed: false } as const;
  }
  const sessionStatus = await resolveSession(mode);
  if (sessionStatus !== "ok") {
    return { status: sessionStatus } as const;
  }
  const session =
    mode === "demo"
      ? await requireDemoActionSession()
      : await requireRealActionSession();
  if (session.mode === "demo") {
    const organizationId = await getNotificationOrganizationIdForClaims(
      session.claims,
      parsed.data,
    );
    if (!organizationId) {
      return { status: "forbidden" } as const;
    }
    try {
      assertDemoOrganizationId(session, organizationId);
    } catch {
      return { status: "forbidden" } as const;
    }
  }
  return {
    status: "ok",
    changed: await markNotificationReadForClaims(session.claims, parsed.data),
  } as const;
}

async function markAll(mode: "real" | "demo", organizationId: string) {
  const parsed = organizationIdSchema.safeParse(organizationId);
  if (!parsed.success) {
    return { status: "ok", marked: 0 } as const;
  }
  const sessionStatus = await resolveSession(mode);
  if (sessionStatus !== "ok") {
    return { status: sessionStatus } as const;
  }
  const session =
    mode === "demo"
      ? await requireDemoActionSession()
      : await requireRealActionSession();
  if (session.mode === "demo") {
    try {
      assertDemoOrganizationId(session, parsed.data);
    } catch {
      return { status: "forbidden" } as const;
    }
  }
  return {
    status: "ok",
    marked: await markAllNotificationsReadForClaims(
      session.claims,
      parsed.data,
    ),
  } as const;
}

// Reads are a GET Route Handler (app/api/notifications or /demo/api/... ).
// These mutations stay actions; they deliberately do not revalidate the layout,
// because the bell reconciles from its own RLS re-query (ADR-0026).
export async function markNotificationReadAction(
  id: string,
): Promise<MarkNotificationReadActionResult> {
  return markOne("real", id);
}

export async function demoMarkNotificationReadAction(
  id: string,
): Promise<MarkNotificationReadActionResult> {
  return markOne("demo", id);
}

export async function markAllNotificationsReadAction(
  organizationId: string,
): Promise<MarkAllNotificationsReadActionResult> {
  return markAll("real", organizationId);
}

export async function demoMarkAllNotificationsReadAction(
  organizationId: string,
): Promise<MarkAllNotificationsReadActionResult> {
  return markAll("demo", organizationId);
}
