import "server-only";
import { cache } from "react";
import { cookies } from "next/headers";
import { isDemoEnabled } from "@/lib/demo/config";
import { getDemoSession } from "@/lib/auth/server";
import { isActiveDemoIdentity, type DemoIdentity } from "@/lib/auth/identity";
import type { VerifiedClaims } from "@/lib/db/with-user-transaction";
import { logError } from "@/lib/observability/logger";
import { resolveDemoAssignment, retireDemoAssignment } from "./assignments";
import { DEMO_ASSIGNMENT_COOKIE } from "./cookies";
import { purgeDemoAssignment } from "./purge";
import { hashDemoToken } from "./request";
import type {
  DemoAssignmentSummary,
  DemoPersonaKey,
} from "@/features/demo/domain";

// Shared per-request demo guard. React cache dedupes the resolve/touch query
// across layout and page; UI surfaces consume the same result once.
export type DemoRequestContext =
  | { status: "disabled" }
  | { status: "none" }
  | { status: "expired" }
  | {
      status: "active";
      assignment: DemoAssignmentSummary;
      claims?: VerifiedClaims;
      identity?: DemoIdentity & { status: "active_demo" };
      persona?: DemoPersonaKey;
    };

function sessionMatchesAssignment(
  resolved: DemoAssignmentSummary,
  identity: DemoIdentity,
  userId: string,
): identity is DemoIdentity & {
  status: "active_demo";
  persona: DemoPersonaKey;
} {
  if (!isActiveDemoIdentity(identity)) return false;
  if (identity.assignmentId !== resolved.assignmentId) return false;
  if (identity.organizationId !== resolved.organizationId) return false;
  if (identity.organizationSlug !== resolved.organizationSlug) return false;
  if (resolved.personaUserIds[identity.persona] !== userId) return false;
  return true;
}

export const getDemoRequestContext = cache(
  async (): Promise<DemoRequestContext> => {
    if (!isDemoEnabled()) {
      return { status: "disabled" };
    }
    const token = (await cookies()).get(DEMO_ASSIGNMENT_COOKIE)?.value;
    if (!token) {
      return { status: "none" };
    }
    const tokenHash = hashDemoToken(token);
    const resolved = await resolveDemoAssignment({ tokenHash, touch: true });
    if (!resolved) {
      try {
        const retired = await retireDemoAssignment(tokenHash);
        if (retired) {
          await purgeDemoAssignment(retired.assignmentId);
        }
      } catch (error) {
        await logError("demo.guard.expire.failed", error, {
          route: "demo.guard",
        });
      }
      return { status: "expired" };
    }

    // Demo routes authenticate only through the demo-named Supabase session.
    // The real cookie is never consulted; an active assignment without a
    // matching active_demo identity is denied.
    const session = await getDemoSession();
    if (session.status !== "active") {
      return { status: "expired" };
    }
    const { claims, identity } = session;
    if (!sessionMatchesAssignment(resolved, identity, claims.sub)) {
      return { status: "expired" };
    }
    return {
      status: "active",
      assignment: resolved,
      claims,
      identity: { ...identity, status: "active_demo" },
      persona: identity.persona,
    };
  },
);
