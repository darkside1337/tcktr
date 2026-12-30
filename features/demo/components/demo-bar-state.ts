import {
  DEMO_MISSION_TICKET,
  DEMO_PERSONAS,
  type DemoAssignmentSummary,
  type DemoPersonaKey,
} from "@/features/demo/domain";

export type DemoBarPersonaKey = "maya" | "jordan" | "priya";

export function demoBarPersonaFor(persona: DemoPersonaKey): DemoBarPersonaKey {
  switch (persona) {
    case "customer":
      return "maya";
    case "agent":
      return "jordan";
    case "owner":
      return "priya";
  }
}

export function demoPersonaForUser(
  personaUserIds: Readonly<Record<DemoPersonaKey, string>>,
  userId: string,
): DemoPersonaKey {
  for (const persona of DEMO_PERSONAS) {
    if (personaUserIds[persona] === userId) {
      return persona;
    }
  }
  return "customer";
}

export function demoResumeRouteMatches(
  persona: DemoPersonaKey,
  organizationSlug: string,
  pathname: string | null,
): boolean {
  if (!pathname) {
    return false;
  }
  const path = pathname.split(/[?#]/, 1)[0].replace(/\/+$/, "");
  const base = `/demo/o/${organizationSlug}`;
  if (persona === "owner") {
    return path === base;
  }
  return path === `${base}/tickets/${DEMO_MISSION_TICKET.number}`;
}

export function demoRemainingSeconds(
  assignment: Pick<DemoAssignmentSummary, "idleExpiresAt" | "expiresAt">,
  nowMs: number = Date.now(),
): number {
  const expiries = [assignment.idleExpiresAt, assignment.expiresAt]
    .map((value) => Date.parse(value))
    .filter((value) => Number.isFinite(value));
  if (expiries.length === 0) {
    return 0;
  }
  const expiry = Math.min(...expiries);
  return Math.max(0, Math.floor((expiry - nowMs) / 1000));
}

export function formatDemoRemaining(seconds: number): {
  time: string;
  timeIso: string;
} {
  const clamped = Math.max(0, Math.floor(seconds));
  const minutes = Math.floor(clamped / 60);
  const secs = clamped % 60;
  return {
    time: `${minutes}:${String(secs).padStart(2, "0")}`,
    timeIso: `PT${minutes}M${secs}S`,
  };
}
