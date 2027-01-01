import "server-only";
import {
  assertDemoOrganizationSlug,
  type ActionSession,
} from "@/lib/auth/action-session";
import { ForbiddenError } from "@/lib/observability/errors";
import {
  resolveOrganizationForClaims,
  type ResolvedOrganization,
} from "./resolve-organization";

// Shared active-organization check for server actions: demo calls must match
// the active assignment's registered slug and id, and every caller needs an
// active membership.
export async function resolveActiveOrganizationForActionSession(
  session: ActionSession,
  organizationSlug: string,
): Promise<ResolvedOrganization> {
  if (session.mode === "demo") {
    assertDemoOrganizationSlug(session, organizationSlug);
  }
  const organization = await resolveOrganizationForClaims(
    session.claims,
    organizationSlug,
  );
  if (!organization || organization.membership.status !== "active") {
    throw new ForbiddenError();
  }
  if (
    session.mode === "demo" &&
    organization.organization.id !== session.organizationId
  ) {
    throw new ForbiddenError();
  }
  return organization;
}
