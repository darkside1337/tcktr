import { notFound, redirect } from "next/navigation";
import { getVerifiedClaims } from "../../../../lib/auth/server";
import { isStaffRole } from "../../../../lib/permissions/roles";
import { resolveOrganizationForClaims } from "../../../../lib/tenant/resolve-organization";

// The shared P-10/P-11 guard. Order is security-relevant and deliberate:
// session, membership under the caller's claims, the canonical slug redirect,
// then the role. Each page re-verifies independently of the layout (ADR-0015).
export async function requireTicketPage(orgSlug: string, subPath = "") {
  const claims = await getVerifiedClaims();
  if (!claims) {
    const next = encodeURIComponent(`/o/${orgSlug}/tickets`);
    redirect(`/login?next=${next}`);
  }

  const resolved = await resolveOrganizationForClaims(claims, orgSlug);
  if (!resolved) {
    notFound();
  }

  const organization = resolved.organization;
  if (resolved.requestedSlug !== organization.slug) {
    redirect(`/o/${organization.slug}/tickets${subPath}`);
  }

  const role = resolved.membership.role;
  if (!isStaffRole(role) && role !== "customer") {
    notFound();
  }

  return { claims, organization, role };
}
