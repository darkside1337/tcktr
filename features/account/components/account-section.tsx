import type { ReactNode } from "react";
import Link from "next/link";
import { SettingsSection } from "../../../components/shared/settings-section";
import { AccountDeletionOwnerBlock } from "./owner-block";

export function AccountSectionView({
  ownerOrganizationNames,
  signOutControl,
}: {
  ownerOrganizationNames: readonly string[];
  signOutControl: ReactNode;
}) {
  return (
    <SettingsSection title="Account">
      <div className="flex flex-col gap-4">
        <div className="flex items-center">{signOutControl}</div>
        {ownerOrganizationNames.length > 0 ? (
          <AccountDeletionOwnerBlock
            organizationNames={ownerOrganizationNames}
          />
        ) : (
          <div className="rounded-lg border border-border p-4">
            <Link
              href="/account/delete"
              className="flex items-center justify-between gap-4 rounded-md text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
            >
              <span className="flex min-w-0 flex-col gap-1">
                <span className="text-base leading-[1.65] font-medium">
                  Delete account
                </span>
                <span className="text-[13px] leading-5 text-muted-foreground">
                  This cannot be undone.
                </span>
              </span>
            </Link>
          </div>
        )}
      </div>
    </SettingsSection>
  );
}
