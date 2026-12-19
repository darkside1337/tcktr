import { notFound, redirect } from "next/navigation";
import { getVerifiedClaims } from "../../../lib/auth/server";
import { resolveOrganization } from "../../../lib/tenant/resolve-organization";

export type OrganizationPageSearchParams = Record<
  string,
  string | string[] | undefined
>;

// The canonical address always stays inside this organisation's own path, so
// the incoming search can be forwarded without becoming an off-site target.
// `path` is a route constant supplied by code, never an untrusted URL.
export function canonicalOrganizationHref(
  canonicalSlug: string,
  path: string,
  searchParams: OrganizationPageSearchParams = {},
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
  return `/o/${canonicalSlug}${path}${query ? `?${query}` : ""}`;
}

// The shared organisation-page guard. Order is security-relevant and
// deliberate: session, membership under the caller's claims, the canonical
// slug redirect, then the caller's role check. Each page re-verifies
// independently of the layout (ADR-0015); the layout's redirect is not trusted.
export async function requireOrganizationPage(
  orgSlug: string,
  options: {
    path: string;
    searchParams?: OrganizationPageSearchParams;
    loginNext?: string;
  },
) {
  const claims = await getVerifiedClaims();
  if (!claims) {
    const next = encodeURIComponent(
      options.loginNext ?? `/o/${orgSlug}${options.path}`,
    );
    redirect(`/login?next=${next}`);
  }

  // Reuse the request-cached tenant read the layout already made: same slug,
  // same request-scoped claims, same active-membership filter (ADR-0015).
  const resolved = await resolveOrganization(orgSlug);
  if (!resolved) {
    notFound();
  }

  const organization = resolved.organization;
  if (resolved.requestedSlug !== organization.slug) {
    redirect(
      canonicalOrganizationHref(
        organization.slug,
        options.path,
        options.searchParams,
      ),
    );
  }

  return { claims, organization, role: resolved.membership.role };
}
