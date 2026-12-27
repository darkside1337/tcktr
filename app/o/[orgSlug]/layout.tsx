import { notFound, redirect } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { AppHeader } from "@/components/shared/app-header";
import { CustomerHeader } from "@/components/shared/customer-header";
import { HeaderActions } from "@/components/shared/header-actions";
import { SidebarNav } from "@/components/shared/sidebar-nav";
import { DemoBarHost } from "@/features/demo/components/demo-bar-host";
import { DemoSessionProvider } from "@/features/demo/components/demo-session";
import { OrgChrome } from "@/features/demo/components/org-p21-chrome";
import { RecoveryPanel } from "@/features/demo/components/guide-panels";
import { getDemoRequestContext } from "@/features/demo/server/guard";
import { getDemoTourContext } from "@/features/demo/server/tour-snapshot";
import { NotificationBell } from "@/features/notifications/components/notification-bell";
import { getUnreadCount } from "@/features/notifications/queries";
import { getVerifiedClaims, getVerifiedUser } from "@/lib/auth/server";
import {
  isAdministratorRole,
  isOrganizationRole,
  ROLE_LABEL_KEYS,
} from "@/lib/permissions/roles";
import { resolveOrganization } from "@/lib/tenant/resolve-organization";

export const dynamic = "force-dynamic";

const SKIP_LINK_CLASS_NAME =
  "sr-only focus:not-sr-only focus:absolute focus:top-4 focus:start-4 focus:z-50 focus:rounded-md focus:bg-card focus:px-4 focus:py-2 focus:text-sm focus:text-foreground focus:outline-2 focus:outline-offset-2 focus:outline-ring";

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
  const [{ orgSlug }, claims, demo] = await Promise.all([
    params,
    getVerifiedClaims(),
    getDemoRequestContext(),
  ]);

  if (demo.status === "expired") {
    redirect("/?demo=expired");
  }

  // A signed-out visitor is not a membership failure: send them to sign in
  // with a safe return to this queue. The page can carry the full URL state.
  if (!claims) {
    const next = encodeURIComponent(`/o/${orgSlug}/tickets`);
    redirect(`/login?next=${next}`);
  }

  const tour = await getDemoTourContext(orgSlug);
  const activeAssignment = tour.assignment;
  const recoveryReason =
    tour.snapshot?.membershipRecovery === true
      ? tour.snapshot.accessIssue
      : null;
  const demoBar = activeAssignment ? (
    <DemoBarHost
      assignment={activeAssignment}
      currentUserId={claims.sub}
      canResume={tour.canResume}
      tourResume={{
        cookieFree: tour.tourCookieFree,
        resumeStep: tour.resumeStep ?? null,
      }}
    />
  ) : null;
  const withDemoSession = (content: React.ReactNode) =>
    activeAssignment ? (
      <DemoSessionProvider initialRemainingSeconds={tour.remainingSeconds}>
        {content}
      </DemoSessionProvider>
    ) : (
      content
    );

  // The membership lookup, the Auth user read and the bell's count are
  // independent. The count is user-global; RLS decides what it can see.
  const [resolved, user, unreadCount] = await Promise.all([
    resolveOrganization(orgSlug),
    getVerifiedUser(),
    getUnreadCount(),
  ]);

  const hasShellRole =
    resolved !== null && isOrganizationRole(resolved.membership.role);
  if (!resolved || !hasShellRole) {
    // A removed or suspended demo persona still needs the active sandbox
    // ribbon (Reset) around the page's normal P-21 not-found surface.
    if (activeAssignment) {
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
    notFound();
  }

  // An old slug renders the canonical chrome here; the page owns the redirect
  // so it can carry the whole filter state. A suspended/removed membership
  // never resolves, so it stays P-21; staff and customers get their own shell.
  const isCustomer = resolved.membership.role === "customer";

  const fullName = user?.user_metadata?.full_name;
  const userName = typeof fullName === "string" ? fullName : undefined;
  const organizationSlug = resolved.organization.slug;
  const t = await getTranslations("Common");
  const tAll = await getTranslations();
  const roleLabel = tAll(ROLE_LABEL_KEYS[resolved.membership.role]);
  // Mark-all is organisation-scoped, so the bell carries this organisation
  // only inside its route; the count and the list stay user-global.
  const countTone = activeAssignment ? ("neutral" as const) : undefined;
  const notificationBell = (
    <NotificationBell
      userId={claims.sub}
      initialUnreadCount={unreadCount}
      organizationId={resolved.organization.id}
      countTone={countTone}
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
            userEmail={user?.email ?? ""}
            userName={userName}
            notificationBell={notificationBell}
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
      {pageContent}
    </OrgChrome>,
  );
}
