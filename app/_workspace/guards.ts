import { notFound, redirect } from "next/navigation";
import { getVerifiedClaims } from "@/lib/auth/server";
import type { VerifiedClaims } from "@/lib/db/with-user-transaction";
import {
  workspacePath,
  type WorkspaceMode,
} from "@/lib/routing/workspace-mode";
import { resolveOrganization } from "@/lib/tenant/resolve-organization";
import { resolveOrganizationForClaims } from "@/lib/tenant/resolve-organization";
import { getDemoRequestContext } from "@/features/demo/server/guard";
import type { OrganizationRole } from "@/lib/permissions/roles";

export type OrganizationPageSearchParams = Record<
  string,
  string | string[] | undefined
>;

export type WorkspacePageGuard = {
  claims: VerifiedClaims;
  organization: { id: string; name: string; slug: string };
  role: OrganizationRole;
};

export function canonicalOrganizationHrefForMode(
  mode: WorkspaceMode,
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
  return `${workspacePath(mode, canonicalSlug, path)}${query ? `?${query}` : ""}`;
}

async function resolveWorkspaceSession(
  mode: WorkspaceMode,
  orgSlug: string,
  loginNext?: string,
): Promise<{ claims: VerifiedClaims }> {
  if (mode === "real") {
    const claims = await getVerifiedClaims();
    if (!claims) {
      const target = loginNext ?? workspacePath("real", orgSlug, "/tickets");
      const next = encodeURIComponent(target);
      redirect(`/login?next=${next}`);
    }
    return { claims };
  }

  const demo = await getDemoRequestContext();
  if (demo.status === "disabled") {
    notFound();
  }
  if (demo.status === "none") {
    redirect("/demo");
  }
  if (demo.status === "expired") {
    redirect("/demo?demo=expired");
  }
  if (!demo.claims || !demo.persona) {
    redirect("/demo?demo=expired");
  }
  if (demo.assignment.organizationSlug !== orgSlug) {
    notFound();
  }
  return { claims: demo.claims };
}

export async function requireWorkspaceOrganizationPage(
  mode: WorkspaceMode,
  orgSlug: string,
  options: {
    path: string;
    searchParams?: OrganizationPageSearchParams;
    loginNext?: string;
  },
): Promise<WorkspacePageGuard> {
  const { claims } = await resolveWorkspaceSession(
    mode,
    orgSlug,
    options.loginNext ?? workspacePath(mode, orgSlug, options.path),
  );

  const resolved =
    mode === "real"
      ? await resolveOrganization(orgSlug)
      : await resolveOrganizationForClaims(claims, orgSlug);
  if (!resolved) {
    notFound();
  }

  const organization = resolved.organization;
  if (resolved.requestedSlug !== organization.slug) {
    redirect(
      canonicalOrganizationHrefForMode(
        mode,
        organization.slug,
        options.path,
        options.searchParams,
      ),
    );
  }

  return {
    claims,
    organization,
    role: resolved.membership.role,
  };
}

export async function requireWorkspaceTicketRolePage(
  mode: WorkspaceMode,
  orgSlug: string,
  subPath: string,
  searchParams: OrganizationPageSearchParams,
  allowedRoles: readonly OrganizationRole[],
): Promise<WorkspacePageGuard> {
  const { claims, organization, role } = await requireWorkspaceOrganizationPage(
    mode,
    orgSlug,
    {
      path: `/tickets${subPath}`,
      searchParams,
      loginNext: workspacePath(mode, orgSlug, "/tickets"),
    },
  );

  if (!allowedRoles.includes(role)) {
    notFound();
  }

  return { claims, organization, role };
}

export async function requireWorkspaceTicketPage(
  mode: WorkspaceMode,
  orgSlug: string,
  subPath = "",
  searchParams: OrganizationPageSearchParams = {},
): Promise<WorkspacePageGuard> {
  const { STAFF_ROLES } = await import("@/lib/permissions/roles");
  return requireWorkspaceTicketRolePage(mode, orgSlug, subPath, searchParams, [
    ...STAFF_ROLES,
    "customer",
  ]);
}

export async function requireWorkspaceCustomerPage(
  mode: WorkspaceMode,
  orgSlug: string,
  subPath = "",
  searchParams: OrganizationPageSearchParams = {},
): Promise<WorkspacePageGuard> {
  return requireWorkspaceTicketRolePage(mode, orgSlug, subPath, searchParams, [
    "customer",
  ]);
}
