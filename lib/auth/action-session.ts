import "server-only";
import { getDemoSession, getRealSession } from "./server";
import { isActiveDemoIdentity } from "./identity";
import {
  ForbiddenError,
  UnauthenticatedError,
} from "@/lib/observability/errors";
import type { VerifiedClaims } from "@/lib/db/with-user-transaction";
import type { DemoPersonaKey } from "@/features/demo/domain";
import { isDemoEnabled } from "@/lib/demo/config";

export type RealActionSession = {
  readonly mode: "real";
  readonly claims: VerifiedClaims;
};

export type DemoActionSession = {
  readonly mode: "demo";
  readonly claims: VerifiedClaims;
  readonly assignmentId: string;
  readonly organizationId: string;
  readonly organizationSlug: string;
  readonly persona: DemoPersonaKey;
};

export type ActionSession = RealActionSession | DemoActionSession;

// Real server actions authenticate exclusively through the real-named session.
// Positively identified demo/legacy/orphan/mismatch/revoked identities fail
// closed as forbidden; an absent session is unauthenticated.
export async function requireRealActionSession(): Promise<RealActionSession> {
  const session = await getRealSession();
  if (session.status === "real") {
    return { mode: "real", claims: session.claims };
  }
  if (session.status === "rejected") {
    throw new ForbiddenError();
  }
  throw new UnauthenticatedError();
}

// Demo server actions authenticate exclusively through the demo-named session
// and require an active assignment in the database. The mode is fixed by the
// wrapper, never supplied by the request.
export async function requireDemoActionSession(): Promise<DemoActionSession> {
  if (!isDemoEnabled()) {
    throw new ForbiddenError();
  }
  const session = await getDemoSession();
  if (session.status === "unauthenticated") {
    throw new UnauthenticatedError();
  }
  if (
    session.status === "rejected" ||
    !isActiveDemoIdentity(session.identity)
  ) {
    throw new ForbiddenError();
  }
  const { identity, claims } = session;
  return {
    mode: "demo",
    claims,
    assignmentId: identity.assignmentId,
    organizationId: identity.organizationId,
    organizationSlug: identity.organizationSlug,
    persona: identity.persona,
  };
}

export async function requireActionSession(
  mode: "real" | "demo",
): Promise<ActionSession> {
  return mode === "demo"
    ? requireDemoActionSession()
    : requireRealActionSession();
}

export function assertDemoOrganizationSlug(
  session: DemoActionSession,
  orgSlug: string,
): void {
  if (!orgSlug || orgSlug !== session.organizationSlug) {
    throw new ForbiddenError();
  }
}

export function assertDemoOrganizationId(
  session: DemoActionSession,
  organizationId: string,
): void {
  if (!organizationId || organizationId !== session.organizationId) {
    throw new ForbiddenError();
  }
}
