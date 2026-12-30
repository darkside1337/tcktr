import {
  canonicalOrganizationHrefForMode,
  requireWorkspaceOrganizationPage,
  type OrganizationPageSearchParams,
} from "@/app/_workspace/guards";

export type { OrganizationPageSearchParams };

export function canonicalOrganizationHref(
  canonicalSlug: string,
  path: string,
  searchParams: OrganizationPageSearchParams = {},
): string {
  return canonicalOrganizationHrefForMode(
    "real",
    canonicalSlug,
    path,
    searchParams,
  );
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
  return requireWorkspaceOrganizationPage("real", orgSlug, options);
}
