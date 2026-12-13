import { notFound, redirect } from "next/navigation";
import { getVerifiedClaims } from "../../../../lib/auth/server";
import { isStaffRole } from "../../../../lib/permissions/roles";
import { resolveOrganizationForClaims } from "../../../../lib/tenant/resolve-organization";

type TicketSearchParams = Record<string, string | string[] | undefined>;

// The canonical address always stays inside this organisation's own ticket
// path, so the incoming search can be forwarded without becoming an off-site
// target. It is forwarded faithfully rather than rebuilt from a subset of keys.
export function canonicalTicketHref(
  canonicalSlug: string,
  subPath: string,
  searchParams: TicketSearchParams,
): string {
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(searchParams)) {
    if (Array.isArray(value)) {
      for (const entry of value) search.append(key, entry);
    } else if (value !== undefined) {
      search.append(key, value);
    }
  }
  const query = search.toString();
  return `/o/${canonicalSlug}/tickets${subPath}${query ? `?${query}` : ""}`;
}

// The shared P-10/P-11 guard. Order is security-relevant and deliberate:
// session, membership under the caller's claims, the canonical slug redirect,
// then the role. Each page re-verifies independently of the layout (ADR-0015).
export async function requireTicketPage(
  orgSlug: string,
  subPath = "",
  searchParams: TicketSearchParams = {},
) {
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
    redirect(canonicalTicketHref(organization.slug, subPath, searchParams));
  }

  const role = resolved.membership.role;
  if (!isStaffRole(role) && role !== "customer") {
    notFound();
  }

  return { claims, organization, role };
}
