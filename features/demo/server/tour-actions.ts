"use server";

import { cookies } from "next/headers";
import { isDemoEnabled } from "@/lib/demo/config";
import { getDemoSession } from "@/lib/auth/server";
import { DEMO_LIMITS } from "@/features/demo/domain";
import { demoRemainingSeconds } from "@/features/demo/components/demo-bar-state";
import { resolveDemoAssignment } from "./assignments";
import {
  clearDemoTourCookie,
  DEMO_ASSIGNMENT_COOKIE,
  demoTourCookie,
} from "./cookies";
import { hashDemoToken, isValidDemoAssignmentToken } from "./request";

export type DemoTourMode = "free" | "resume";

export type DemoTourModeResult = { ok: true } | { ok: false };

export async function setDemoTourModeAction(
  mode: DemoTourMode,
): Promise<DemoTourModeResult> {
  if (mode !== "free" && mode !== "resume") {
    return { ok: false };
  }
  if (!isDemoEnabled()) {
    return { ok: false };
  }

  const cookieStore = await cookies();
  const token = cookieStore.get(DEMO_ASSIGNMENT_COOKIE)?.value;
  if (!token || !isValidDemoAssignmentToken(token)) {
    return { ok: false };
  }

  const session = await getDemoSession();
  if (session.status !== "active") {
    return { ok: false };
  }

  const resolved = await resolveDemoAssignment({
    tokenHash: hashDemoToken(token),
    touch: false,
  });
  if (!resolved) {
    return { ok: false };
  }

  const { identity, claims } = session;
  if (
    identity.assignmentId !== resolved.assignmentId ||
    identity.organizationId !== resolved.organizationId ||
    identity.organizationSlug !== resolved.organizationSlug ||
    identity.persona === null ||
    resolved.personaUserIds[identity.persona] !== claims.sub
  ) {
    return { ok: false };
  }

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
