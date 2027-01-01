"use server";

import { cookies } from "next/headers";
import { isDemoEnabled } from "@/lib/demo/config";
import { getDemoSession } from "@/lib/auth/server";
import { DEMO_LIMITS } from "@/features/demo/domain";
import { demoRemainingSeconds } from "@/features/demo/components/demo-bar-state";
import {
  resolveDemoAssignment,
  type DemoResolvedAssignment,
} from "./assignments";
import {
  clearDemoTourCookie,
  DEMO_ASSIGNMENT_COOKIE,
  DEMO_TOUR_COOKIE,
  demoTourCookie,
} from "./cookies";
import { demoIdentityMatchesAssignment } from "./identity-match";
import { hashDemoToken, isValidDemoAssignmentToken } from "./request";

export type DemoTourMode = "free" | "resume";

export type DemoTourModeResult = { ok: true } | { ok: false };

async function resolveActiveDemoTourContext(): Promise<{
  cookieStore: Awaited<ReturnType<typeof cookies>>;
  resolved: DemoResolvedAssignment;
} | null> {
  if (!isDemoEnabled()) {
    return null;
  }
  const cookieStore = await cookies();
  const token = cookieStore.get(DEMO_ASSIGNMENT_COOKIE)?.value;
  if (!token || !isValidDemoAssignmentToken(token)) {
    return null;
  }
  const session = await getDemoSession();
  if (session.status !== "active") {
    return null;
  }
  const resolved = await resolveDemoAssignment({
    tokenHash: hashDemoToken(token),
    touch: false,
  });
  if (!resolved) {
    return null;
  }
  if (
    !demoIdentityMatchesAssignment(
      session.identity,
      resolved,
      session.claims.sub,
    )
  ) {
    return null;
  }
  return { cookieStore, resolved };
}

export async function setDemoTourModeAction(
  mode: DemoTourMode,
): Promise<DemoTourModeResult> {
  if (mode !== "free" && mode !== "resume") {
    return { ok: false };
  }
  const context = await resolveActiveDemoTourContext();
  if (!context) {
    return { ok: false };
  }
  const { cookieStore, resolved } = context;

  if (mode === "resume") {
    const write = clearDemoTourCookie();
    cookieStore.set(write.name, write.value, write.options);
    return { ok: true };
  }

  const remaining = Math.min(
    demoRemainingSeconds(resolved),
    DEMO_LIMITS.absoluteTtlSeconds,
  );
  if (remaining <= 0) {
    return { ok: false };
  }
  const write = demoTourCookie(resolved.assignmentId, remaining);
  cookieStore.set(write.name, write.value, write.options);
  return { ok: true };
}

// Lazy cleanup for a stale/mismatched tour cookie (SPEC §17.1). Only an active
// demo context bound to the assignment may clear the tour cookie, and only the
// tour cookie: never real/demo auth or the assignment cookie.
export async function clearStaleDemoTourCookieAction(): Promise<{
  ok: boolean;
}> {
  const context = await resolveActiveDemoTourContext();
  if (!context) {
    return { ok: false };
  }
  const { cookieStore, resolved } = context;
  const current = cookieStore.get(DEMO_TOUR_COOKIE)?.value;
  if (current === undefined || current === `free:${resolved.assignmentId}`) {
    return { ok: true };
  }
  const write = clearDemoTourCookie();
  cookieStore.set(write.name, write.value, write.options);
  return { ok: true };
}
