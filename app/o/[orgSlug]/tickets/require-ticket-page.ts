import { notFound } from "next/navigation";
import {
  requireOrganizationPage,
  type OrganizationPageSearchParams,
} from "@/app/o/[orgSlug]/require-organization-page";
import { STAFF_ROLES, type OrganizationRole } from "@/lib/permissions/roles";

// The shared P-10/P-11/P-12 guard. The common session, membership and canonical
// redirect live in requireOrganizationPage; the role check stays here so the
// redirect runs before it.
export async function requireTicketRolePage(
  orgSlug: string,
  subPath: string,
  searchParams: OrganizationPageSearchParams,
  allowedRoles: readonly OrganizationRole[],
) {
  const { claims, organization, role } = await requireOrganizationPage(
    orgSlug,
    {
      path: `/tickets${subPath}`,
      searchParams,
      loginNext: `/o/${orgSlug}/tickets`,
    },
  );

  if (!allowedRoles.includes(role)) {
    notFound();
  }

  return { claims, organization, role };
}

export async function requireTicketPage(
  orgSlug: string,
  subPath = "",
  searchParams: OrganizationPageSearchParams = {},
) {
  return requireTicketRolePage(orgSlug, subPath, searchParams, [
    ...STAFF_ROLES,
    "customer",
  ]);
}
