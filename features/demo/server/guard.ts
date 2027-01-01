import "server-only";
import { cache } from "react";
import { cookies } from "next/headers";
import { isDemoEnabled } from "@/lib/demo/config";
import { getDemoSession } from "@/lib/auth/server";
import type { ActiveDemoIdentity } from "@/lib/auth/identity";
import type { VerifiedClaims } from "@/lib/db/with-user-transaction";
import { logError } from "@/lib/observability/logger";
import { resolveDemoAssignment } from "./assignments";
import { DEMO_ASSIGNMENT_COOKIE } from "./cookies";
import { demoIdentityMatchesAssignment } from "./identity-match";
import { purgeDemoTokenByHash } from "./purge";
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
      identity?: ActiveDemoIdentity;
      persona?: DemoPersonaKey;
    };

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
        await purgeDemoTokenByHash(tokenHash);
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
    if (!demoIdentityMatchesAssignment(identity, resolved, claims.sub)) {
      return { status: "expired" };
    }
    return {
      status: "active",
      assignment: resolved,
      claims,
      identity,
      persona: identity.persona,
    };
  },
);
