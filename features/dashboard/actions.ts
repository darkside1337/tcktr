"use server";

import { getVerifiedClaims } from "@/lib/auth/server";
import { isCodedError } from "@/lib/observability/errors";
import { logError } from "@/lib/observability/logger";
import { isStaffRole } from "@/lib/permissions/roles";
import { resolveOrganizationForClaims } from "@/lib/tenant/resolve-organization";
import { organizationSlugSchema } from "@/features/organizations/schemas";
import { getTicketCountsRevisionForClaims } from "./queries";

export type CountsRevisionActionResult = { revision: string } | null;

// Freshness probe for the dashboard's stale-counts notice. Every failure on
// the path is the same null answer: the caller keeps its last counts and shows
// the refresh path, and no ticket row ever crosses this boundary.
export async function checkTicketCountsRevisionAction(
  organizationSlug: string,
): Promise<CountsRevisionActionResult> {
  try {
    const slug = organizationSlugSchema.safeParse(organizationSlug);
    if (!slug.success) {
      return null;
    }

    const verifiedClaims = await getVerifiedClaims();
    if (!verifiedClaims) {
      return null;
    }

    const resolved = await resolveOrganizationForClaims(
      verifiedClaims,
      slug.data,
    );
    if (!resolved || !isStaffRole(resolved.membership.role)) {
      return null;
    }

    const result = await getTicketCountsRevisionForClaims(
      verifiedClaims,
      resolved.organization.id,
    );

    return result ? { revision: result.revision } : null;
  } catch (error) {
    if (!isCodedError(error)) {
      await logError("action.dashboard.counts_revision.failed", error, {
        action: "checkTicketCountsRevisionAction",
      });
    }
    return null;
  }
}
