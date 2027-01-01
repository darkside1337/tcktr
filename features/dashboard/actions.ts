"use server";

import {
  assertDemoOrganizationSlug,
  requireActionSession,
  type ActionSession,
} from "@/lib/auth/action-session";
import { isCodedError } from "@/lib/observability/errors";
import { logError } from "@/lib/observability/logger";
import { isStaffRole } from "@/lib/permissions/roles";
import { resolveOrganizationForClaims } from "@/lib/tenant/resolve-organization";
import { organizationSlugSchema } from "@/features/organizations/schemas";
import { getTicketCountsRevisionForClaims } from "./queries";

export type CountsRevisionActionResult = { revision: string } | null;

async function countsRevisionForSession(
  session: ActionSession,
  rawSlug: unknown,
  actionName: string,
): Promise<CountsRevisionActionResult> {
  try {
    const slug = organizationSlugSchema.safeParse(rawSlug);
    if (!slug.success) {
      return null;
    }
    if (session.mode === "demo") {
      try {
        assertDemoOrganizationSlug(session, slug.data);
      } catch {
        return null;
      }
    }

    const resolved = await resolveOrganizationForClaims(
      session.claims,
      slug.data,
    );
    if (
      !resolved ||
      !isStaffRole(resolved.membership.role) ||
      (session.mode === "demo" &&
        resolved.organization.id !== session.organizationId)
    ) {
      return null;
    }

    const result = await getTicketCountsRevisionForClaims(
      session.claims,
      resolved.organization.id,
    );

    return result ? { revision: result.revision } : null;
  } catch (error) {
    if (!isCodedError(error)) {
      await logError("action.dashboard.counts_revision.failed", error, {
        action: actionName,
      });
    }
    return null;
  }
}

async function checkTicketCountsRevisionForMode(
  mode: "real" | "demo",
  organizationSlug: string,
  actionName: string,
): Promise<CountsRevisionActionResult> {
  const slug = organizationSlugSchema.safeParse(organizationSlug);
  if (!slug.success) {
    return null;
  }
  const session = await requireActionSession(mode).catch(() => null);
  if (!session) {
    return null;
  }
  return countsRevisionForSession(session, slug.data, actionName);
}

// Freshness probe for the dashboard's stale-counts notice. Every failure on
// the path is the same null answer: the caller keeps its last counts and shows
// the refresh path, and no ticket row ever crosses this boundary.
export async function checkTicketCountsRevisionAction(
  organizationSlug: string,
): Promise<CountsRevisionActionResult> {
  return checkTicketCountsRevisionForMode(
    "real",
    organizationSlug,
    "checkTicketCountsRevisionAction",
  );
}

export async function demoCheckTicketCountsRevisionAction(
  organizationSlug: string,
): Promise<CountsRevisionActionResult> {
  return checkTicketCountsRevisionForMode(
    "demo",
    organizationSlug,
    "demoCheckTicketCountsRevisionAction",
  );
}
