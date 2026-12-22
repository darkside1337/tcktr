import { notFound, redirect } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { AppHeader } from "@/components/shared/app-header";
import { CustomerHeader } from "@/components/shared/customer-header";
import { HeaderActions } from "@/components/shared/header-actions";
import { SidebarNav } from "@/components/shared/sidebar-nav";
import { NotificationBell } from "@/features/notifications/components/notification-bell";
import { getUnreadCount } from "@/features/notifications/queries";
import { getVerifiedClaims, getVerifiedUser } from "@/lib/auth/server";
import {
  isAdministratorRole,
  isStaffRole,
  ROLE_LABEL_KEYS,
} from "@/lib/permissions/roles";
import { resolveOrganization } from "@/lib/tenant/resolve-organization";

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
  const [{ orgSlug }, claims] = await Promise.all([
    params,
    getVerifiedClaims(),
  ]);

  // A signed-out visitor is not a membership failure: send them to sign in
  // with a safe return to this queue. The page can carry the full URL state.
  if (!claims) {
    const next = encodeURIComponent(`/o/${orgSlug}/tickets`);
    redirect(`/login?next=${next}`);
  }

  // The membership lookup, the Auth user read and the bell's count are
  // independent. The count is user-global; RLS decides what it can see.
  const [resolved, user, unreadCount] = await Promise.all([
    resolveOrganization(orgSlug),
    getVerifiedUser(),
    getUnreadCount(),
  ]);

  if (!resolved) {
    notFound();
  }

  // An old slug renders the canonical chrome here; the page owns the redirect
  // so it can carry the whole filter state. A suspended/removed membership
  // never resolves, so it stays P-21; staff and customers get their own shell.
  const isStaff = isStaffRole(resolved.membership.role);
  const isCustomer = resolved.membership.role === "customer";
  if (!isStaff && !isCustomer) {
    notFound();
  }

  const fullName = user?.user_metadata?.full_name;
  const userName = typeof fullName === "string" ? fullName : undefined;
  const organizationSlug = resolved.organization.slug;
  const t = await getTranslations("Common");
  const tAll = await getTranslations();
  const roleLabel = tAll(ROLE_LABEL_KEYS[resolved.membership.role]);
  // Mark-all is organisation-scoped, so the bell carries this organisation
  // only inside its route; the count and the list stay user-global.
  const notificationBell = (
    <NotificationBell
      userId={claims.sub}
      initialUnreadCount={unreadCount}
      organizationId={resolved.organization.id}
    />
  );

  if (isCustomer) {
    return (
      <div className="flex min-h-svh flex-col bg-background">
        <a
          href="#main-content"
          className="sr-only focus:not-sr-only focus:absolute focus:top-4 focus:start-4 focus:z-50 focus:rounded-md focus:bg-card focus:px-4 focus:py-2 focus:text-sm focus:text-foreground focus:outline-2 focus:outline-offset-2 focus:outline-ring"
        >
          {t("skipToRequests")}
        </a>
        <CustomerHeader
          organizationName={resolved.organization.name}
          organizationSlug={organizationSlug}
          roleLabel={roleLabel}
          userEmail={user?.email ?? ""}
          userName={userName}
          notificationBell={notificationBell}
        />
        <main
          id="main-content"
          data-shell="customer"
          className="group/shell mx-auto flex min-h-0 w-full max-w-[880px] flex-1 flex-col"
        >
          {children}
        </main>
      </div>
    );
  }

  const canManageOrganization = isAdministratorRole(resolved.membership.role);

  return (
    <div className="flex min-h-svh flex-col bg-background">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:absolute focus:top-4 focus:start-4 focus:z-50 focus:rounded-md focus:bg-card focus:px-4 focus:py-2 focus:text-sm focus:text-foreground focus:outline-2 focus:outline-offset-2 focus:outline-ring"
      >
        {t("skipToMain")}
      </a>
      <AppHeader
        organizationName={resolved.organization.name}
        roleLabel={roleLabel}
        userEmail={user?.email ?? ""}
        userName={userName}
        notificationBell={notificationBell}
        navigation={
          <SidebarNav
            organizationSlug={organizationSlug}
            idPrefix="sheet"
            canManageOrganization={canManageOrganization}
            variant="drawer"
            account={
              <HeaderActions
                userEmail={user?.email ?? ""}
                userName={userName}
                variant="drawer"
              />
            }
          />
        }
      />
      <div className="flex min-h-0 flex-1">
        <aside className="hidden w-[200px] shrink-0 border-e border-border bg-card md:block">
          <SidebarNav
            organizationSlug={organizationSlug}
            idPrefix="rail"
            canManageOrganization={canManageOrganization}
          />
        </aside>
        <main
          id="main-content"
          data-shell="staff"
          className="group/shell flex min-h-0 min-w-0 flex-1 flex-col"
        >
          {children}
        </main>
      </div>
    </div>
  );
}
