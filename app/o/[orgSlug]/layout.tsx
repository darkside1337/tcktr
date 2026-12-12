import { notFound, redirect } from "next/navigation";
import { AppHeader } from "../../../components/shared/app-header";
import { SidebarNav } from "../../../components/shared/sidebar-nav";
import { getVerifiedClaims, getVerifiedUser } from "../../../lib/auth/server";
import {
  isAdministratorRole,
  isStaffRole,
  type OrganizationRole,
} from "../../../lib/permissions/roles";
import { resolveOrganization } from "../../../lib/tenant/resolve-organization";

const ROLE_LABEL: Record<OrganizationRole, string> = {
  owner: "Owner",
  admin: "Admin",
  agent: "Agent",
  customer: "Customer",
};

// Presentation only (ADR-0015): resolves the organisation and the viewer's
// active membership, chooses the shell, and passes nothing that authorizes.
// Pages and mutations re-verify independently.
export default async function OrganizationLayout({
  children,
  params,
}: {
  children: React.ReactNode;
  params: Promise<{ orgSlug: string }>;
}) {
  const { orgSlug } = await params;

  // A signed-out visitor is not a membership failure: send them to sign in
  // with a safe return to this queue. The page can carry the full URL state.
  const claims = await getVerifiedClaims();
  if (!claims) {
    const next = encodeURIComponent(`/o/${orgSlug}/tickets`);
    redirect(`/login?next=${next}`);
  }

  const resolved = await resolveOrganization(orgSlug);

  if (!resolved) {
    notFound();
  }

  // An old slug renders the canonical chrome here; the page owns the redirect
  // so it can carry the whole filter state.
  // Customer chrome arrives with S-03; in S-00 a customer membership is
  // not-found rather than a staff shell.
  if (!isStaffRole(resolved.membership.role)) {
    notFound();
  }

  const user = await getVerifiedUser();
  const fullName = user?.user_metadata?.full_name;
  const userName = typeof fullName === "string" ? fullName : undefined;
  const organizationSlug = resolved.organization.slug;
  const canManageSettings = isAdministratorRole(resolved.membership.role);

  return (
    <div className="flex min-h-svh flex-col bg-background">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:absolute focus:top-4 focus:left-4 focus:z-50 focus:rounded-md focus:bg-card focus:px-4 focus:py-2 focus:text-sm focus:text-foreground focus:outline-2 focus:outline-offset-2 focus:outline-ring"
      >
        Skip to queue
      </a>
      <AppHeader
        organizationName={resolved.organization.name}
        roleLabel={ROLE_LABEL[resolved.membership.role]}
        userEmail={user?.email ?? ""}
        userName={userName}
        navigation={
          <SidebarNav
            organizationSlug={organizationSlug}
            idPrefix="sheet"
            canManageSettings={canManageSettings}
          />
        }
      />
      <div className="flex min-h-0 flex-1">
        <aside className="hidden w-[200px] shrink-0 border-r border-border bg-card md:block">
          <SidebarNav
            organizationSlug={organizationSlug}
            idPrefix="rail"
            canManageSettings={canManageSettings}
          />
        </aside>
        <main
          id="main-content"
          className="flex min-h-0 min-w-0 flex-1 flex-col"
        >
          {children}
        </main>
      </div>
    </div>
  );
}
