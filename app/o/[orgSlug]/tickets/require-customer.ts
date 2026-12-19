import { notFound } from "next/navigation";
import {
  requireOrganizationPage,
  type OrganizationPageSearchParams,
} from "@/app/o/[orgSlug]/require-organization-page";

// The customer-only guard P-11 and P-12 share. The common session, membership
// and canonical redirect live in requireOrganizationPage; the role check stays
// here so the redirect runs before it.
export async function requireCustomerPage(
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

  if (role !== "customer") {
    notFound();
  }

  return { claims, organization };
}
