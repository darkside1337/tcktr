"use client";

import { cn } from "cn";
import { InvitationCreateForm } from "./invitation-create-form";
import { InvitationLinkNotice, useInvitationsPanel } from "./invitations-panel";

// The create/result row. At 1440 the 720 create section keeps the link in its
// 390 column beside it; at 390 the link replaces the form above the list.
export function InvitationCreateRegion({
  organizationId,
}: {
  organizationId: string;
}) {
  const { issued } = useInvitationsPanel();

  return (
    <div className="flex w-full flex-col gap-6 md:flex-row md:items-start md:gap-4">
      <div
        id="create-invitation"
        data-invitation-create
        className={cn(
          "w-full scroll-mt-24 md:w-[720px] md:max-w-[720px] md:shrink-0",
          issued && "max-md:hidden",
        )}
      >
        <InvitationCreateForm organizationId={organizationId} />
      </div>
      <InvitationLinkNotice />
    </div>
  );
}
