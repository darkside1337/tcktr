import "server-only";
import { notFound, redirect } from "next/navigation";
import type { VerifiedClaims } from "@/lib/db/with-user-transaction";
import type {
  DemoAssignmentSummary,
  DemoPersonaKey,
} from "@/features/demo/domain";
import { getDemoRequestContext } from "./guard";

export type ActiveDemoPageContext = {
  assignment: DemoAssignmentSummary;
  claims: VerifiedClaims;
  persona: DemoPersonaKey;
};

// Shared route-level demo guard for the workspace pages and demo layout. The
// checks run in this order so disabled/none/expired/mismatch always land on the
// same recovery paths.
export async function requireActiveDemoPageContext(
  orgSlug: string,
): Promise<ActiveDemoPageContext> {
  const demo = await getDemoRequestContext();
  if (demo.status === "disabled") {
    notFound();
  }
  if (demo.status === "none") {
    redirect("/demo");
  }
  if (demo.status === "expired") {
    redirect("/demo?demo=expired");
  }
  if (!demo.claims || !demo.persona) {
    redirect("/demo?demo=expired");
  }
  if (demo.assignment.organizationSlug !== orgSlug) {
    notFound();
  }
  return {
    assignment: demo.assignment,
    claims: demo.claims,
    persona: demo.persona,
  };
}
