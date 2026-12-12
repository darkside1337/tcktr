import { notFound, redirect } from "next/navigation";
import { getVerifiedClaims } from "../../../../lib/auth/server";
import { resolveOrganizationForClaims } from "../../../../lib/tenant/resolve-organization";

// The customer-only guard P-11 and P-12 share. Order is security-relevant and
// deliberate: session, then membership under the caller's claims, then the
// canonical slug redirect, then the role. Each page re-verifies independently
// of the layout (ADR-0015); the layout's own redirect is not trusted here.
export async function requireCustomerPage(orgSlug: string, subPath = "") {
  const claims = await getVerifiedClaims();
  if (!claims) {
    // The layout intercepts a signed-out visit; this branch is defensive and
    // keeps the same P-09 return the shared layout uses.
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

  if (resolved.membership.role !== "customer") {
    notFound();
  }

  return { claims, organization };
}
