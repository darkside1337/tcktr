import { notFound, redirect } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { AppHeader } from "@/components/shared/app-header";
import { CustomerHeader } from "@/components/shared/customer-header";
import { HeaderActions } from "@/components/shared/header-actions";
import { OrgChrome } from "@/components/shared/org-chrome";
import { SidebarNav } from "@/components/shared/sidebar-nav";
import { WorkspaceModeProvider } from "@/components/shared/workspace-mode";
import { DemoBarHost } from "@/features/demo/components/demo-bar-host";
import { DemoSessionProvider } from "@/features/demo/components/demo-session";
import { RecoveryPanel } from "@/features/demo/components/guide-panels";
import { StaleTourCookieClear } from "@/features/demo/components/stale-tour-cookie-clear";
import { DEMO_PEOPLE } from "@/features/demo/domain";
import { getDemoRequestContext } from "@/features/demo/server/guard";
import { getDemoTourContext } from "@/features/demo/server/tour-snapshot";
import { NotificationBell } from "@/features/notifications/components/notification-bell";
import { getUnreadCountForClaims } from "@/features/notifications/queries";
import {
  isAdministratorRole,
  isOrganizationRole,
  ROLE_LABEL_KEYS,
} from "@/lib/permissions/roles";
import { resolveOrganizationForClaims } from "@/lib/tenant/resolve-organization";

export const dynamic = "force-dynamic";

const SKIP_LINK_CLASS_NAME =
  "sr-only focus:not-sr-only focus:absolute focus:top-4 focus:start-4 focus:z-50 focus:rounded-md focus:bg-card focus:px-4 focus:py-2 focus:text-sm focus:text-foreground focus:outline-2 focus:outline-offset-2 focus:outline-ring";

// Demo-only workspace shell. Authorization uses only the demo-named session
// plus an active assignment whose registered organisation slug matches this
// route; the real cookie never authenticates or unauthenticates this layout.
export default async function DemoOrganizationLayout({
  children,
  params,
}: {
  children: React.ReactNode;
  params: Promise<{ orgSlug: string }>;
}) {
  const [{ orgSlug }, demo] = await Promise.all([
    params,
    getDemoRequestContext(),
  ]);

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

  const claims = demo.claims;
  const tour = await getDemoTourContext(orgSlug);
  const activeAssignment = demo.assignment;
  const recoveryReason =
    tour.snapshot?.membershipRecovery === true
      ? tour.snapshot.accessIssue
      : null;
  const demoBar = (
    <DemoBarHost
      assignment={activeAssignment}
      currentUserId={claims.sub}
      canResume={tour.canResume}
      tourResume={{
        cookieFree: tour.tourCookieFree,
        resumeStep: tour.resumeStep ?? null,
      }}
    />
  );
  const withDemoSession = (content: React.ReactNode) => (
    <WorkspaceModeProvider mode="demo">
      <DemoSessionProvider initialRemainingSeconds={tour.remainingSeconds}>
        {content}
        {tour.tourCookieClear ? <StaleTourCookieClear /> : null}
      </DemoSessionProvider>
    </WorkspaceModeProvider>
  );

  const [resolved, unreadCount] = await Promise.all([
    resolveOrganizationForClaims(claims, orgSlug),
    getUnreadCountForClaims(claims),
  ]);

  const personaName = DEMO_PEOPLE[demo.persona].name;
  const userEmail =
    typeof claims.claims.email === "string" ? claims.claims.email : "";

  const hasShellRole =
    resolved !== null && isOrganizationRole(resolved.membership.role);
  if (!resolved || !hasShellRole) {
    return withDemoSession(
      <div className="flex min-h-svh flex-col bg-background">
        {demoBar}
        <main
          id="main-content"
          data-shell="demo-recovery"
          className="flex min-h-0 flex-1 flex-col"
        >
          {recoveryReason ? (
            <div className="p-4 md:p-8">
              <RecoveryPanel reason={recoveryReason} />
            </div>
          ) : null}
          {children}
        </main>
      </div>,
    );
  }

  const isCustomer = resolved.membership.role === "customer";
  const organizationSlug = resolved.organization.slug;
  const t = await getTranslations("Common");
  const tAll = await getTranslations();
  const roleLabel = tAll(ROLE_LABEL_KEYS[resolved.membership.role]);
  const notificationBell = (
    <NotificationBell
      userId={claims.sub}
      initialUnreadCount={unreadCount}
      organizationId={resolved.organization.id}
      countTone="neutral"
    />
  );
  const recoveryNotice = recoveryReason ? (
    <div className="p-4 md:px-8 md:pt-8">
      <RecoveryPanel reason={recoveryReason} />
    </div>
  ) : null;
  const pageContent = recoveryNotice ? (
    <>
      {recoveryNotice}
      {children}
    </>
  ) : (
    children
  );

  if (isCustomer) {
    return withDemoSession(
      <OrgChrome
        variant="customer"
        skip={
          <a href="#main-content" className={SKIP_LINK_CLASS_NAME}>
            {t("skipToRequests")}
          </a>
        }
        demoBar={demoBar}
        header={
          <CustomerHeader
            organizationName={resolved.organization.name}
            organizationSlug={organizationSlug}
            roleLabel={roleLabel}
            userEmail={userEmail}
            userName={personaName}
            notificationBell={notificationBell}
            mode="demo"
          />
        }
      >
        {pageContent}
      </OrgChrome>,
    );
  }

  const canManageOrganization = isAdministratorRole(resolved.membership.role);

  return withDemoSession(
    <OrgChrome
      variant="staff"
      skip={
        <a href="#main-content" className={SKIP_LINK_CLASS_NAME}>
          {t("skipToMain")}
        </a>
      }
      demoBar={demoBar}
      header={
        <AppHeader
          organizationName={resolved.organization.name}
          roleLabel={roleLabel}
          userEmail={userEmail}
          userName={personaName}
          notificationBell={notificationBell}
          navigation={
            <SidebarNav
              organizationSlug={organizationSlug}
              idPrefix="sheet"
              canManageOrganization={canManageOrganization}
              variant="drawer"
              account={
                <HeaderActions
                  userEmail={userEmail}
                  userName={personaName}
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
      {pageContent}
    </OrgChrome>,
  );
}
