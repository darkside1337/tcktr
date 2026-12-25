import "server-only";
import { logError } from "@/lib/observability/logger";
import {
  DEMO_MISSION_TICKET,
  DEMO_PERSONAS,
  demoLandingPath,
  type DemoAssignmentSummary,
  type DemoPersonaKey,
} from "@/features/demo/domain";
import {
  claimDemoSlot,
  resolveDemoAssignment,
  retireDemoAssignment,
  seedAndActivateDemoAssignment,
} from "./assignments";
import { createDemoAuthUser } from "./auth-users";
import {
  clearDemoAssignmentCookie,
  clearSupabaseAuthCookies,
  demoAssignmentCookie,
  type DemoCookieWrite,
  type RequestCookiePair,
} from "./cookies";
import { runLazyDemoSweep, purgeDemoAssignment } from "./purge";
import {
  generateDemoAssignmentToken,
  hashDemoIp,
  hashDemoToken,
} from "./request";
import { mintDemoPersonaSession } from "./session";

export type DemoStartResult =
  | {
      status: "started";
      assignment: DemoAssignmentSummary;
      location: string;
      cookies: DemoCookieWrite[];
    }
  | { status: "busy"; location: "/?demo=busy" };

export type DemoSwitchResult =
  | {
      status: "switched";
      persona: DemoPersonaKey;
      location: string;
      cookies: DemoCookieWrite[];
    }
  | { status: "expired"; location: "/?demo=expired" };

export type DemoResetResult =
  DemoStartResult | { status: "expired"; location: "/?demo=expired" };

export type DemoExitResult = {
  status: "exited";
  location: "/";
  cookies: DemoCookieWrite[];
};

const BUSY_LOCATION = "/?demo=busy" as const;
const EXPIRED_LOCATION = "/?demo=expired" as const;

function errorCode(error: unknown): string | undefined {
  let current: unknown = error;
  for (let depth = 0; depth < 8 && current; depth += 1) {
    if (typeof current === "object" && current !== null) {
      const code = (current as { code?: unknown }).code;
      if (typeof code === "string") return code;
      current = (current as { cause?: unknown }).cause;
    } else {
      break;
    }
  }
  return undefined;
}

function isDemoCapacityError(error: unknown): boolean {
  const code = errorCode(error);
  if (code === "53000") return true;
  const message = error instanceof Error ? error.message : "";
  return /demo_capacity_reached|demo_ip_limit_reached/.test(message);
}

function missionLocation(slug: string): string {
  return `${demoLandingPath("customer", slug)}/${DEMO_MISSION_TICKET.number}`;
}

async function compensateFailedProvisioning(input: {
  assignmentId: string;
  tokenHash: string;
  createdUserIds: readonly string[];
}): Promise<void> {
  try {
    await retireDemoAssignment(input.tokenHash);
  } catch (error) {
    await logError("demo.provision.retire_after_failure.failed", error, {
      route: "demo.service",
    });
  }
  try {
    await purgeDemoAssignment(input.assignmentId, {
      authUserIds: input.createdUserIds,
      lookupAuthUsersByEmail: true,
    });
  } catch (error) {
    // The assignment keeps its purging snapshot; the sweep retries it.
    await logError("demo.provision.compensate.failed", error, {
      route: "demo.service",
    });
  }
}

async function provisionDemoAssignment(input: {
  ip: string;
  existingCookies?: readonly RequestCookiePair[];
}): Promise<DemoStartResult> {
  const token = generateDemoAssignmentToken();
  const tokenHash = hashDemoToken(token);
  const ipHash = hashDemoIp(input.ip);
  let claim;
  try {
    claim = await claimDemoSlot({ tokenHash, ipHash });
  } catch (error) {
    if (isDemoCapacityError(error)) {
      return { status: "busy", location: BUSY_LOCATION };
    }
    throw error;
  }

  const createdUserIds: string[] = [];
  const personaUserIds = {} as Record<DemoPersonaKey, string>;
  try {
    for (const persona of DEMO_PERSONAS) {
      const user = await createDemoAuthUser({
        assignmentId: claim.assignmentId,
        persona,
      });
      createdUserIds.push(user.id);
      personaUserIds[persona] = user.id;
    }

    const activation = await seedAndActivateDemoAssignment({
      assignmentId: claim.assignmentId,
      personaUserIds,
    });
    const assignment: DemoAssignmentSummary = {
      assignmentId: claim.assignmentId,
      organizationId: activation.organizationId,
      organizationSlug: activation.organizationSlug,
      personaUserIds: { ...personaUserIds },
      idleExpiresAt: activation.idleExpiresAt,
      expiresAt: activation.expiresAt,
    };
    const sessionCookies = await mintDemoPersonaSession({
      assignmentId: claim.assignmentId,
      persona: "customer",
      userId: personaUserIds.customer,
      existingCookies: input.existingCookies,
    });
    return {
      status: "started",
      assignment,
      location: missionLocation(activation.organizationSlug),
      cookies: [demoAssignmentCookie(token), ...sessionCookies],
    };
  } catch (error) {
    await compensateFailedProvisioning({
      assignmentId: claim.assignmentId,
      tokenHash,
      createdUserIds,
    });
    throw error;
  }
}

async function retireAndPurgeExpiredToken(tokenHash: string): Promise<void> {
  try {
    const retired = await retireDemoAssignment(tokenHash);
    if (retired) {
      await purgeDemoAssignment(retired.assignmentId);
    }
  } catch (error) {
    await logError("demo.expire.cleanup.failed", error, {
      route: "demo.service",
    });
  }
}

export async function startDemoAssignment(input: {
  ip: string;
  existingCookies?: readonly RequestCookiePair[];
}): Promise<DemoStartResult> {
  await runLazyDemoSweep();
  return provisionDemoAssignment(input);
}

export async function switchDemoPersona(input: {
  token: string | null;
  persona: DemoPersonaKey;
  existingCookies?: readonly RequestCookiePair[];
}): Promise<DemoSwitchResult> {
  await runLazyDemoSweep();
  if (!input.token) {
    return { status: "expired", location: EXPIRED_LOCATION };
  }
  const tokenHash = hashDemoToken(input.token);
  const resolved = await resolveDemoAssignment({ tokenHash, touch: true });
  if (!resolved) {
    await retireAndPurgeExpiredToken(tokenHash);
    return { status: "expired", location: EXPIRED_LOCATION };
  }
  const userId = resolved.personaUserIds[input.persona];
  const cookies = await mintDemoPersonaSession({
    assignmentId: resolved.assignmentId,
    persona: input.persona,
    userId,
    existingCookies: input.existingCookies,
  });
  return {
    status: "switched",
    persona: input.persona,
    location: demoLandingPath(input.persona, resolved.organizationSlug),
    cookies,
  };
}

export async function resetDemoAssignment(input: {
  token: string | null;
  ip: string;
  existingCookies?: readonly RequestCookiePair[];
}): Promise<DemoResetResult> {
  await runLazyDemoSweep();
  if (!input.token) {
    return { status: "expired", location: EXPIRED_LOCATION };
  }
  const tokenHash = hashDemoToken(input.token);
  const resolved = await resolveDemoAssignment({ tokenHash, touch: false });
  if (!resolved) {
    await retireAndPurgeExpiredToken(tokenHash);
    return { status: "expired", location: EXPIRED_LOCATION };
  }
  const retired = await retireDemoAssignment(tokenHash);
  if (!retired) {
    return { status: "expired", location: EXPIRED_LOCATION };
  }
  await purgeDemoAssignment(resolved.assignmentId, {
    authUserIds: Object.values(resolved.personaUserIds),
  });
  return provisionDemoAssignment({
    ip: input.ip,
    existingCookies: input.existingCookies,
  });
}

export async function exitDemoAssignment(input: {
  token: string | null;
  existingCookies?: readonly RequestCookiePair[];
}): Promise<DemoExitResult> {
  const existingCookies = input.existingCookies ?? [];
  if (input.token) {
    const tokenHash = hashDemoToken(input.token);
    const resolved = await resolveDemoAssignment({ tokenHash, touch: false });
    const retired = await retireDemoAssignment(tokenHash);
    const assignmentId = retired?.assignmentId ?? resolved?.assignmentId;
    if (assignmentId) {
      const authUserIds =
        resolved?.assignmentId === assignmentId
          ? Object.values(resolved.personaUserIds)
          : undefined;
      await purgeDemoAssignment(assignmentId, { authUserIds });
    }
  }
  return {
    status: "exited",
    location: "/",
    cookies: [
      clearDemoAssignmentCookie(),
      ...clearSupabaseAuthCookies(existingCookies),
    ],
  };
}
