import type { OrganizationPageSearchParams } from "@/app/o/[orgSlug]/require-organization-page";
import { requireTicketRolePage } from "@/app/o/[orgSlug]/tickets/require-ticket-page";

// The customer-only guard P-11 and P-12 share.
export async function requireCustomerPage(
  orgSlug: string,
  subPath = "",
  searchParams: OrganizationPageSearchParams = {},
) {
  const { claims, organization } = await requireTicketRolePage(
    orgSlug,
    subPath,
    searchParams,
    ["customer"],
  );

  return { claims, organization };
}
