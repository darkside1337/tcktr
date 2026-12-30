import { notFound, redirect } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { AppHeader } from "@/components/shared/app-header";
import { CustomerHeader } from "@/components/shared/customer-header";
import { HeaderActions } from "@/components/shared/header-actions";
import { SidebarNav } from "@/components/shared/sidebar-nav";
import { WorkspaceModeProvider } from "@/components/shared/workspace-mode";
import { OrgChrome } from "@/components/shared/org-chrome";
import { NotificationBell } from "@/features/notifications/components/notification-bell";
import { getUnreadCountForClaims } from "@/features/notifications/queries";
import { getVerifiedClaims, getVerifiedUser } from "@/lib/auth/server";
import {
  isAdministratorRole,
  isOrganizationRole,
  ROLE_LABEL_KEYS,
} from "@/lib/permissions/roles";
import { resolveOrganizationForClaims } from "@/lib/tenant/resolve-organization";

export const dynamic = "force-dynamic";

const SKIP_LINK_CLASS_NAME =
  "sr-only focus:not-sr-only focus:absolute focus:top-4 focus:start-4 focus:z-50 focus:rounded-md focus:bg-card focus:px-4 focus:py-2 focus:text-sm focus:text-foreground focus:outline-2 focus:outline-offset-2 focus:outline-ring";

// Presentation only (ADR-0015): resolves the organisation and the viewer's
// active membership, chooses the shell, and passes nothing that authorizes.
// Pages and mutations re-verify independently. Real routes use only the real
// named session; demo cookies and demo chrome never participate here.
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

  if (!claims) {
    const next = encodeURIComponent(`/o/${orgSlug}/tickets`);
    redirect(`/login?next=${next}`);
  }

  const [resolved, user, unreadCount] = await Promise.all([
    resolveOrganizationForClaims(claims, orgSlug),
    getVerifiedUser(),
    getUnreadCountForClaims(claims),
  ]);

  const hasShellRole =
    resolved !== null && isOrganizationRole(resolved.membership.role);
  if (!resolved || !hasShellRole) {
    notFound();
  }

  const isCustomer = resolved.membership.role === "customer";
  const fullName = user?.user_metadata?.full_name;
  const userName = typeof fullName === "string" ? fullName : undefined;
  const organizationSlug = resolved.organization.slug;
  const t = await getTranslations("Common");
  const tAll = await getTranslations();
  const roleLabel = tAll(ROLE_LABEL_KEYS[resolved.membership.role]);
  const notificationBell = (
    <NotificationBell
      userId={claims.sub}
      initialUnreadCount={unreadCount}
      organizationId={resolved.organization.id}
    />
  );

  if (isCustomer) {
    return (
      <WorkspaceModeProvider mode="real">
        <OrgChrome
          variant="customer"
          skip={
            <a href="#main-content" className={SKIP_LINK_CLASS_NAME}>
              {t("skipToRequests")}
            </a>
          }
          header={
            <CustomerHeader
              organizationName={resolved.organization.name}
              organizationSlug={organizationSlug}
              roleLabel={roleLabel}
              userEmail={user?.email ?? ""}
              userName={userName}
              notificationBell={notificationBell}
              mode="real"
            />
          }
        >
          {children}
        </OrgChrome>
      </WorkspaceModeProvider>
    );
  }

  const canManageOrganization = isAdministratorRole(resolved.membership.role);

  return (
    <WorkspaceModeProvider mode="real">
      <OrgChrome
        variant="staff"
        skip={
          <a href="#main-content" className={SKIP_LINK_CLASS_NAME}>
            {t("skipToMain")}
          </a>
        }
        header={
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
        }
        aside={
          <SidebarNav
            organizationSlug={organizationSlug}
            idPrefix="rail"
            canManageOrganization={canManageOrganization}
          />
        }
      >
        {children}
      </OrgChrome>
    </WorkspaceModeProvider>
  );
}
