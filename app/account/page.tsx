import type { ReactNode } from "react";
import { notFound, redirect } from "next/navigation";
import { AccountView } from "@/features/account/components/account-view";
import { AppearanceSectionView } from "@/features/account/components/appearance-section";
import { AccountSectionView } from "@/features/account/components/account-section";
import { LanguageSectionView } from "@/features/account/components/language-section";
import { MembershipsSection } from "@/features/account/components/memberships-section";
import { ProfileSectionLive } from "@/features/account/components/profile-section-live";
import { SignOutButton } from "@/features/account/components/sign-out-button";
import { ThemeToggle } from "@/features/account/components/theme-toggle-live";
import { getAccountOverviewForClaims } from "@/features/account/queries";
import { isLanguageSwitcherVisible } from "@/i18n/server-config";
import { ensureProfile } from "@/lib/auth/ensure-profile";
import { getVerifiedClaims, getVerifiedUser } from "@/lib/auth/server";
import { isDemoEnabled, isDemoUploadsEnabled } from "@/lib/demo/config";
import { getAppLocale } from "@/lib/i18n/request-locale";
import { ProfileDeletedError } from "@/lib/observability/errors";

export const dynamic = "force-dynamic";

export default async function AccountPage() {
  const claims = await getVerifiedClaims();
  if (!claims) {
    redirect(`/login?next=${encodeURIComponent("/account")}`);
  }

  const user = await getVerifiedUser();
  if (!user?.email) {
    notFound();
  }

  try {
    await ensureProfile(user);
  } catch (error) {
    if (error instanceof ProfileDeletedError) {
      redirect("/account/delete");
    }
    throw error;
  }

  const overview = await getAccountOverviewForClaims(claims);
  if (!overview) {
    notFound();
  }
  if (overview.isDeleted) {
    redirect("/account/delete");
  }

  let languageSection: ReactNode;
  if (isLanguageSwitcherVisible()) {
    languageSection = <LanguageSectionView locale={await getAppLocale()} />;
  }
  const uploadsOff = isDemoEnabled() && !isDemoUploadsEnabled();

  return (
    <AccountView
      profile={
        <ProfileSectionLive
          initialDisplayName={overview.displayName}
          email={user.email}
          initialAvatarUrl={overview.avatarUrl}
          uploadsOff={uploadsOff}
        />
      }
      appearance={<AppearanceSectionView toggle={<ThemeToggle />} />}
      language={languageSection}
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
