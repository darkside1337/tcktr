import { notFound } from "next/navigation";
import { isStaffRole } from "@/lib/permissions/roles";
import {
  canonicalOrganizationHref,
  requireOrganizationPage,
  type OrganizationPageSearchParams,
} from "@/app/o/[orgSlug]/require-organization-page";

export function canonicalTicketHref(
  canonicalSlug: string,
  subPath: string,
  searchParams: OrganizationPageSearchParams,
): string {
  return canonicalOrganizationHref(
    canonicalSlug,
    `/tickets${subPath}`,
    searchParams,
  );
}

// The shared P-10/P-11 guard. The common session, membership and canonical
// redirect live in requireOrganizationPage; the role check stays here so the
// redirect runs before it.
export async function requireTicketPage(
  orgSlug: string,
  subPath = "",
  searchParams: OrganizationPageSearchParams = {},
) {
  const { claims, organization, role } = await requireOrganizationPage(
    orgSlug,
    {
      path: `/tickets${subPath}`,
      searchParams,
      loginNext: `/o/${orgSlug}/tickets`,
    },
  );

  if (!isStaffRole(role) && role !== "customer") {
    notFound();
  }

  return { claims, organization, role };
}
