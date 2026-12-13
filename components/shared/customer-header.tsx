import Link from "next/link";
import { HeaderActions, OrganisationSwitchLink } from "./header-actions";

type CustomerHeaderProps = {
  organizationName: string;
  organizationSlug: string;
  roleLabel: string;
  userEmail: string;
  userName?: string;
};

// Customer chrome: one calm bar inset to the 880 column, no rail, and the role
// still unmistakable in the same chip the staff bar uses (FLOWS §2.1).
export function CustomerHeader({
  organizationName,
  organizationSlug,
  roleLabel,
  userEmail,
  userName,
}: CustomerHeaderProps) {
  return (
    <header className="flex h-14 w-full shrink-0 items-center border-b border-border bg-card px-4 md:px-0">
      <div className="mx-auto flex h-14 w-full min-w-0 max-w-[880px] items-center justify-between gap-3 max-md:gap-1.5">
        <div className="flex min-w-0 items-center gap-2">
          <OrganisationSwitchLink
            organizationName={organizationName}
            roleLabel={roleLabel}
            className="flex min-w-0 items-center gap-2 rounded-full px-2 py-1 text-foreground hover:bg-muted focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring max-md:px-1"
          />
          <Link
            href={`/o/${organizationSlug}/tickets`}
            className="hidden shrink-0 items-center rounded-full px-2 py-1 text-[13px] leading-5 font-medium text-muted-foreground hover:bg-muted hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring md:inline-flex"
          >
            My requests
          </Link>
        </div>

        <div className="flex shrink-0 items-center gap-1">
          <HeaderActions userEmail={userEmail} userName={userName} />
        </div>
      </div>
    </header>
  );
}
