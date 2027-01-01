import { redirect } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { AccountLine } from "@/components/shared/account-line";
import { AuthCard } from "@/components/shared/auth-card";
import { AuthShell } from "@/components/shared/auth-shell";
import { SignOutAction } from "@/components/shared/sign-out-action";
import { NotificationBell } from "@/features/notifications/components/notification-bell";
import { getUnreadCountForClaims } from "@/features/notifications/queries";
import { CreateOrganizationDialog } from "@/features/organizations/components/create-organization-dialog";
import { OrgPickerRow } from "@/features/organizations/components/org-picker-row";
import { listOrganizationsForClaims } from "@/features/organizations/queries";
import { ensureProfile } from "@/lib/auth/ensure-profile";
import { getVerifiedClaims, getVerifiedUser } from "@/lib/auth/server";
import { ProfileDeletedError } from "@/lib/observability/errors";
import { isStaffRole } from "@/lib/permissions/roles";

export const dynamic = "force-dynamic";

function monogramFor(name: string): string {
  return name.trim().slice(0, 1).toUpperCase() || "?";
}

type OrganisationsPageProps = {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

export default async function OrganisationsPage({
  searchParams,
}: OrganisationsPageProps) {
  const claims = await getVerifiedClaims();
  if (!claims) {
    redirect("/login");
  }

  const { create } = await searchParams;
  const openCreate = create === "1";

  const organizations = await listOrganizationsForClaims(claims);

  // One organisation is not a choice: go straight to that role's landing
  // without rendering the picker. Staff land on the dashboard (P-16),
  // customers on their requests (P-09). The explicit account-menu entry
  // (create=1) bypasses that straight-through path so a second organisation
  // can be created.
  if (organizations.length === 1 && !openCreate) {
    const only = organizations[0];
    redirect(
      isStaffRole(only.role) ? `/o/${only.slug}` : `/o/${only.slug}/tickets`,
    );
  }

  const user = await getVerifiedUser();
  if (!user) {
    redirect("/login");
  }

  try {
    await ensureProfile(user);
  } catch (error) {
    if (error instanceof ProfileDeletedError) {
      redirect("/account/delete");
    }
    throw error;
  }

  const hasOrganizations = organizations.length > 0;
  const fullName = user.user_metadata?.full_name;
  const displayName = typeof fullName === "string" ? fullName : undefined;
  // The bell ships on every authenticated screen; this picker has no header.
  const [unreadCount, t, tCommon] = await Promise.all([
    getUnreadCountForClaims(claims),
    getTranslations("Organizations.picker"),
    getTranslations("Common"),
  ]);

  return (
    <AuthShell
      skipLabel={tCommon("skipToContent")}
      actions={
        <NotificationBell
          userId={claims.sub}
          initialUnreadCount={unreadCount}
        />
      }
      footer={
        <AccountLine
          email={user.email ?? ""}
          name={displayName}
          action={<SignOutAction />}
        />
      }
    >
      <AuthCard
        title={t("title")}
        lead={hasOrganizations ? t("lead") : t("empty")}
      >
        {hasOrganizations ? (
          <ul className="flex flex-col gap-2">
            {organizations.map((organization) => (
              <li key={organization.id}>
                <OrgPickerRow
                  organization={organization}
                  monogram={monogramFor(organization.name)}
                  href={
                    isStaffRole(organization.role)
                      ? `/o/${organization.slug}`
                      : `/o/${organization.slug}/tickets`
                  }
                />
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-base leading-[1.65] text-muted-foreground">
            {t("emptyLead")}
          </p>
        )}
        <CreateOrganizationDialog
          viewerId={claims.sub}
          triggerVariant={hasOrganizations ? "secondary" : "default"}
          defaultOpen={openCreate}
        />
      </AuthCard>
    </AuthShell>
  );
}
