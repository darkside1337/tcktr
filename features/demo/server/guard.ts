import "server-only";
import { cache } from "react";
import { cookies } from "next/headers";
import { isDemoEnabled } from "@/lib/demo/config";
import { logError } from "@/lib/observability/logger";
import { resolveDemoAssignment, retireDemoAssignment } from "./assignments";
import { DEMO_ASSIGNMENT_COOKIE } from "./cookies";
import { purgeDemoAssignment } from "./purge";
import { hashDemoToken } from "./request";
import type { DemoAssignmentSummary } from "@/features/demo/domain";

// Shared per-request demo guard. React cache dedupes the resolve/touch query
// across layout and page; UI surfaces consume the same result once.
export type DemoRequestContext =
  | { status: "disabled" }
  | { status: "none" }
  | { status: "active"; assignment: DemoAssignmentSummary }
  | { status: "expired" };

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
    if (resolved) {
      return { status: "active", assignment: resolved };
    }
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
  },
);
