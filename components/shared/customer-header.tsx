import Link from "next/link";
import { useTranslations } from "next-intl";
import { CustomerRequestsLink } from "./customer-requests-link";
import { HeaderActions, OrganisationSwitchLink } from "./header-actions";
import { TcktrLogo } from "./tcktr-logo";

type CustomerHeaderProps = {
  organizationName: string;
  organizationSlug: string;
  roleLabel: string;
  userEmail: string;
  userName?: string;
  // S-09's live bell, composed by the layout that read the unread count.
  notificationBell?: React.ReactNode;
};

// The reverse lockup is white and disappears on the light canvas, so light
// renders the primary (navy) treatment instead. Neither copy carries a name:
// the enclosing link is labelled.
function HeaderLockup() {
  return (
    <>
      <TcktrLogo
        arrangement="horizontal"
        treatment="reverse"
        width={70}
        decorative
        className="hidden h-[30px] w-auto dark:block"
      />
      <TcktrLogo
        arrangement="horizontal"
        treatment="primary"
        width={70}
        decorative
        className="block h-[30px] w-auto dark:hidden"
      />
    </>
  );
}

// Customer chrome: one calm bar inset to the 880 column, no rail, and the role
// still unmistakable in the same chip the staff bar uses (FLOWS §2.1). The
// lockup and the current "My requests" item match the P-23 frame; New request
// stays in the P-09 page header (FLOWS §2.2).
export function CustomerHeader({
  organizationName,
  organizationSlug,
  roleLabel,
  userEmail,
  userName,
  notificationBell,
}: CustomerHeaderProps) {
  const t = useTranslations("Common");

  return (
    <header className="flex h-14 w-full shrink-0 items-center border-b border-border bg-card px-4 md:px-0">
      <div className="mx-auto flex h-14 w-full min-w-0 max-w-[880px] items-center gap-2 md:gap-4">
        <div className="flex h-full min-w-0 items-center gap-2 md:gap-4">
          <Link
            href="/"
            aria-label={t("header.home")}
            dir="ltr"
            className="hidden shrink-0 items-center rounded-md focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring md:inline-flex"
          >
            <HeaderLockup />
          </Link>
          <span
            aria-hidden="true"
            className="hidden h-5 w-px shrink-0 bg-border md:block"
          />
          <OrganisationSwitchLink
            organizationName={organizationName}
            roleLabel={roleLabel}
            className="flex min-w-0 items-center gap-2 rounded-full px-2 py-1 text-foreground hover:bg-muted focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring max-md:px-1"
          />
          <CustomerRequestsLink organizationSlug={organizationSlug} />
        </div>

        <div className="ms-auto flex shrink-0 items-center gap-1">
          <HeaderActions
            userEmail={userEmail}
            userName={userName}
            avatarOnly
            notificationBell={notificationBell}
            accountLabelTarget={userName}
          />
        </div>
      </div>
    </header>
  );
}
