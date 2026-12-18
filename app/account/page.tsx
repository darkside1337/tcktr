import { notFound, redirect } from "next/navigation";
import { AccountView } from "../../features/account/components/account-view";
import { AppearanceSectionView } from "../../features/account/components/appearance-section";
import { AccountSectionView } from "../../features/account/components/account-section";
import { MembershipsSection } from "../../features/account/components/memberships-section";
import { ProfileSectionLive } from "../../features/account/components/profile-section-live";
import { SignOutButton } from "../../features/account/components/sign-out-button";
import { ThemeToggle } from "../../features/account/components/theme-toggle-live";
import { getAccountOverviewForClaims } from "../../features/account/queries";
import { getVerifiedClaims, getVerifiedUser } from "../../lib/auth/server";

export const dynamic = "force-dynamic";

export default async function AccountPage() {
  const claims = await getVerifiedClaims();
  if (!claims) {
    redirect(`/login?next=${encodeURIComponent("/account")}`);
  }

  const [overview, user] = await Promise.all([
    getAccountOverviewForClaims(claims),
    getVerifiedUser(),
  ]);
  if (!overview || !user?.email) {
    notFound();
  }
  if (overview.isDeleted) {
    redirect("/account/delete");
  }

  return (
    <AccountView
      profile={
        <ProfileSectionLive
          initialDisplayName={overview.displayName}
          email={user.email}
          initialAvatarUrl={overview.avatarUrl}
        />
      }
      appearance={<AppearanceSectionView toggle={<ThemeToggle />} />}
      organisations={<MembershipsSection memberships={overview.memberships} />}
      account={
        <AccountSectionView
          ownerOrganizationNames={overview.activeOwnedOrganizationNames}
          signOutControl={<SignOutButton />}
        />
      }
    />
  );
}
