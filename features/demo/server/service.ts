import "server-only";
import { logError } from "@/lib/observability/logger";
import {
  DEMO_MISSION_TICKET,
  DEMO_PERSONAS,
  demoLandingPath,
  demoMissionTicketPath,
  type DemoAssignmentSummary,
  type DemoPersonaKey,
} from "@/features/demo/domain";
import {
  getStaffTicketDetail,
  getTicketDetail,
} from "@/features/tickets/queries";
import type { VerifiedClaims } from "@/lib/db/with-user-transaction";
import {
  claimDemoSlot,
  registerDemoPersonaIdentity,
  resolveDemoAssignment,
  retireDemoAssignment,
  seedAndActivateDemoAssignment,
  verifyActiveDemoPersona,
  type DemoResolvedAssignment,
} from "./assignments";
import {
  createDemoAuthUser,
  deleteVerifiedDemoAuthUsers,
  revokeDemoAuthSession,
  type DemoAuthUserEntry,
} from "./auth-users";
import {
  clearDemoAssignmentCookie,
  clearDemoTourCookie,
  clearDemoAuthCookies,
  demoAssignmentCookie,
  type DemoCookieWrite,
  type RequestCookiePair,
} from "./cookies";
import {
  purgeDemoAssignment,
  purgeDemoTokenByHash,
  runLazyDemoSweep,
} from "./purge";
import {
  generateDemoAssignmentToken,
  hashDemoIp,
  hashDemoToken,
  type DemoSwitchIntent,
} from "./request";
import {
  extractDemoAccessTokenFromCookies,
  mintDemoPersonaSession,
} from "./session";

export type DemoStartResult =
  | {
      status: "started";
      assignment: DemoAssignmentSummary;
      location: string;
      cookies: DemoCookieWrite[];
    }
  | { status: "busy"; location: "/demo?demo=busy" };

type DemoExpiredResult = {
  status: "expired";
  location: "/demo?demo=expired";
  cookies: DemoCookieWrite[];
};

export type DemoSwitchResult =
  | {
      status: "switched";
      persona: DemoPersonaKey;
      location: string;
      cookies: DemoCookieWrite[];
    }
  | DemoExpiredResult;

export type DemoResetResult = DemoStartResult | DemoExpiredResult;

export type DemoExitResult = {
  status: "exited";
  location: "/";
  cookies: DemoCookieWrite[];
};

const BUSY_LOCATION = "/demo?demo=busy" as const;
const EXPIRED_LOCATION = "/demo?demo=expired" as const;

function clearDemoCookies(
  existingCookies: readonly RequestCookiePair[] = [],
): DemoCookieWrite[] {
  return [
    clearDemoAssignmentCookie(),
    clearDemoTourCookie(),
    ...clearDemoAuthCookies(existingCookies),
  ];
}

function expiredDemoResult(
  existingCookies: readonly RequestCookiePair[] = [],
): DemoExpiredResult {
  return {
    status: "expired",
    location: EXPIRED_LOCATION,
    cookies: clearDemoCookies(existingCookies),
  };
}

function isCompletedPurge(outcome: { status: string }): boolean {
  return outcome.status === "purged" || outcome.status === "reconciling";
}

async function logDemoError(
  event: string,
  error: unknown,
  context: {
    route: string;
    assignmentId?: string;
  },
): Promise<void> {
  await logError(event, error, context).catch(() => undefined);
}

async function revokeOldDemoSession(
  existingCookies: readonly RequestCookiePair[],
  event: string,
): Promise<void> {
  const accessToken = extractDemoAccessTokenFromCookies(existingCookies);
  if (!accessToken) return;
  try {
    await revokeDemoAuthSession(accessToken);
  } catch (error) {
    await logDemoError(event, error, { route: "demo.service" });
  }
}

function withTourContinueHint(location: string): string {
  const hashIndex = location.indexOf("#");
  const base = hashIndex === -1 ? location : location.slice(0, hashIndex);
  const hash = hashIndex === -1 ? "" : location.slice(hashIndex);
  const separator = base.includes("?") ? "&" : "?";
  return `${base}${separator}tour=continue${hash}`;
}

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

function missionClaims(userId: string): VerifiedClaims {
  return {
    sub: userId,
    claims: { sub: userId, role: "authenticated" },
  };
}

async function resolveMissionLocation(input: {
  persona: DemoPersonaKey;
  organizationId: string;
  organizationSlug: string;
  userId: string;
}): Promise<string> {
  const fallback = demoLandingPath(input.persona, input.organizationSlug);
  try {
    const claims = missionClaims(input.userId);
    const ticket =
      input.persona === "customer"
        ? await getTicketDetail(
            claims,
            input.organizationId,
            DEMO_MISSION_TICKET.number,
          )
        : await getStaffTicketDetail(
            claims,
            input.organizationId,
            DEMO_MISSION_TICKET.number,
          );
    if (!ticket || input.persona === "owner") return fallback;
    return demoMissionTicketPath(input.organizationSlug);
  } catch (error) {
    await logDemoError("demo.switch.mission_lookup.failed", error, {
      route: "demo.service",
    });
    return fallback;
  }
}

async function resolveActiveDemoActionContext(input: {
  token: string | null;
  existingCookies: readonly RequestCookiePair[];
  phase: "switch" | "reset";
}): Promise<
  | { tokenHash: string; resolved: DemoResolvedAssignment }
  | { expired: DemoExpiredResult }
> {
  await revokeOldDemoSession(
    input.existingCookies,
    `demo.${input.phase}.revoke.failed`,
  );
  if (!input.token) {
    return { expired: expiredDemoResult(input.existingCookies) };
  }
  const tokenHash = hashDemoToken(input.token);
  let resolved;
  try {
    resolved = await resolveDemoAssignment({ tokenHash, touch: false });
  } catch (error) {
    await logDemoError(`demo.${input.phase}.resolve.failed`, error, {
      route: "demo.service",
    });
    return { expired: expiredDemoResult(input.existingCookies) };
  }
  if (!resolved) {
    await retireAndPurgeExpiredToken(tokenHash);
    return { expired: expiredDemoResult(input.existingCookies) };
  }
  return { tokenHash, resolved };
}

async function compensateFailedProvisioning(input: {
  assignmentId: string;
  tokenHash: string;
  attemptUsers: readonly DemoAuthUserEntry[];
}): Promise<void> {
  try {
    await retireDemoAssignment(input.tokenHash);
  } catch (error) {
    await logError("demo.provision.retire_after_failure.failed", error, {
      route: "demo.service",
    });
  }
  try {
    let outcome = await purgeDemoAssignment(input.assignmentId);
    if (outcome.status === "preflight_failed") {
      const registered = new Set(
        Object.values(outcome.personaUserIds).filter(
          (value): value is string => typeof value === "string",
        ),
      );
      const unregisteredAttemptUsers = input.attemptUsers.filter(
        (entry) => !registered.has(entry.userId),
      );
      if (
        outcome.failedChecks.includes("orphan_marker_identity") &&
        unregisteredAttemptUsers.length > 0
      ) {
        const deletion = await deleteVerifiedDemoAuthUsers(
          input.assignmentId,
          unregisteredAttemptUsers,
        );
        if (deletion.unverified.length > 0) {
          await logError(
            "demo.provision.compensation.ownership_unverified",
            new Error("demo provisioning identity ownership unverified"),
            { route: "demo.service" },
          );
          throw new Error(
            "demo_provisioning_compensation_ownership_unverified",
          );
        }
        outcome = await purgeDemoAssignment(input.assignmentId);
      }
      if (outcome.status === "preflight_failed") {
        await logError(
          "demo.provision.compensation.preflight_failed",
          new Error("demo purge preflight failed during compensation"),
          { route: "demo.service" },
        );
        throw new Error("demo_provisioning_compensation_blocked");
      }
    }
  } catch (error) {
    // The assignment keeps its non-active purging state for retry; unverified
    // Auth identities are left untouched and the failure is surfaced.
    await logError("demo.provision.compensate.failed", error, {
      route: "demo.service",
    });
    throw error;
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

  const attemptUsers: DemoAuthUserEntry[] = [];
  const personaUserIds = {} as Record<DemoPersonaKey, string>;
  try {
    for (const persona of DEMO_PERSONAS) {
      const user = await createDemoAuthUser({
        assignmentId: claim.assignmentId,
        persona,
      });
      attemptUsers.push({ userId: user.id, persona });
      await registerDemoPersonaIdentity({
        assignmentId: claim.assignmentId,
        persona,
        userId: user.id,
      });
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
      location: demoMissionTicketPath(activation.organizationSlug),
      cookies: [demoAssignmentCookie(token), ...sessionCookies],
    };
  } catch (error) {
    await compensateFailedProvisioning({
      assignmentId: claim.assignmentId,
      tokenHash,
      attemptUsers,
    });
    throw error;
  }
}

async function retireAndPurgeExpiredToken(tokenHash: string): Promise<void> {
  try {
    await purgeDemoTokenByHash(tokenHash);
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
  intent?: DemoSwitchIntent;
  existingCookies?: readonly RequestCookiePair[];
}): Promise<DemoSwitchResult> {
  await runLazyDemoSweep();
  const existingCookies = input.existingCookies ?? [];
  const context = await resolveActiveDemoActionContext({
    token: input.token,
    existingCookies,
    phase: "switch",
  });
  if ("expired" in context) {
    return context.expired;
  }
  const { tokenHash, resolved } = context;
  const userId = resolved.personaUserIds[input.persona];
  let verified = false;
  if (typeof userId === "string") {
    try {
      verified = await verifyActiveDemoPersona({
        assignmentId: resolved.assignmentId,
        organizationId: resolved.organizationId,
        persona: input.persona,
        userId,
      });
    } catch (error) {
      await logDemoError("demo.switch.verify.failed", error, {
        route: "demo.service",
        assignmentId: resolved.assignmentId,
      });
    }
  }
  if (!verified) {
    await logDemoError(
      "demo.switch.identity_unverified",
      new Error("demo persona identity is not active for this assignment"),
      {
        route: "demo.service",
        assignmentId: resolved.assignmentId,
      },
    );
    return expiredDemoResult(existingCookies);
  }
  const touched = await resolveDemoAssignment({ tokenHash, touch: true });
  if (!touched || touched.assignmentId !== resolved.assignmentId) {
    await retireAndPurgeExpiredToken(tokenHash);
    return expiredDemoResult(existingCookies);
  }
  const cookies = await mintDemoPersonaSession({
    assignmentId: touched.assignmentId,
    persona: input.persona,
    userId,
    existingCookies: input.existingCookies,
  });
  const location =
    input.intent === "mission"
      ? withTourContinueHint(
          await resolveMissionLocation({
            persona: input.persona,
            organizationId: touched.organizationId,
            organizationSlug: touched.organizationSlug,
            userId,
          }),
        )
      : demoLandingPath(input.persona, touched.organizationSlug);
  return {
    status: "switched",
    persona: input.persona,
    location,
    cookies,
  };
}

export async function resetDemoAssignment(input: {
  token: string | null;
  ip: string;
  existingCookies?: readonly RequestCookiePair[];
}): Promise<DemoResetResult> {
  await runLazyDemoSweep();
  const existingCookies = input.existingCookies ?? [];
  const context = await resolveActiveDemoActionContext({
    token: input.token,
    existingCookies,
    phase: "reset",
  });
  if ("expired" in context) {
    return context.expired;
  }
  const { tokenHash, resolved } = context;
  let retired;
  try {
    retired = await retireDemoAssignment(tokenHash);
  } catch (error) {
    await logDemoError("demo.reset.retire.failed", error, {
      route: "demo.service",
      assignmentId: resolved.assignmentId,
    });
    return expiredDemoResult(existingCookies);
  }
  if (!retired) {
    return expiredDemoResult(existingCookies);
  }
  let purgeOutcome;
  try {
    purgeOutcome = await purgeDemoAssignment(resolved.assignmentId);
  } catch (error) {
    await logDemoError("demo.reset.purge.failed", error, {
      route: "demo.service",
      assignmentId: resolved.assignmentId,
    });
    return expiredDemoResult(existingCookies);
  }
  if (!isCompletedPurge(purgeOutcome)) {
    await logDemoError(
      "demo.reset.purge.preflight_failed",
      new Error("demo purge preflight failed"),
      { route: "demo.service", assignmentId: resolved.assignmentId },
    );
    return expiredDemoResult(existingCookies);
  }
  const result = await provisionDemoAssignment({
    ip: input.ip,
    existingCookies: input.existingCookies,
  });
  return result.status === "started"
    ? { ...result, cookies: [...result.cookies, clearDemoTourCookie()] }
    : result;
}

export async function exitDemoAssignment(input: {
  token: string | null;
  existingCookies?: readonly RequestCookiePair[];
}): Promise<DemoExitResult> {
  const existingCookies = input.existingCookies ?? [];
  await revokeOldDemoSession(existingCookies, "demo.exit.revoke.failed");
  let assignmentId: string | undefined;
  if (input.token) {
    try {
      const tokenHash = hashDemoToken(input.token);
      const resolved = await resolveDemoAssignment({ tokenHash, touch: false });
      assignmentId = resolved?.assignmentId;
      const retired = await retireDemoAssignment(tokenHash);
      assignmentId = retired?.assignmentId ?? assignmentId;
      if (assignmentId) {
        const outcome = await purgeDemoAssignment(assignmentId);
        if (!isCompletedPurge(outcome)) {
          await logDemoError(
            "demo.exit.purge.preflight_failed",
            new Error("demo purge preflight failed"),
            { route: "demo.service", assignmentId },
          );
        }
      }
    } catch (error) {
      await logDemoError("demo.exit.cleanup.failed", error, {
        route: "demo.service",
        ...(assignmentId === undefined ? {} : { assignmentId }),
      });
    }
  }
  return {
    status: "exited",
    location: "/",
    cookies: clearDemoCookies(existingCookies),
  };
}
