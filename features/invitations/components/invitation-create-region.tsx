"use client";

import { cn } from "cn";
import { InvitationCreateForm } from "./invitation-create-form";
import {
  InvitationLinkCard,
  useInvitationsPanel,
  type IssuedInvitationLink,
} from "./invitations-panel";
import { InvitationRevokedNotice } from "./revoke-invitation-notice";

// The create/result row. At 1440 the 720 create section keeps the one-time
// link or revoke notice in its right-hand column; at 390 the result leads and
// the link replaces the form above the list.
export function InvitationResultColumn({
  issued,
  revokeSuccess,
}: {
  issued: IssuedInvitationLink | null;
  revokeSuccess: string | null;
}) {
  if (!issued && !revokeSuccess) return null;

  return (
    <div
      data-invitation-result
      className="flex w-full min-w-0 flex-1 flex-col gap-4 max-md:order-first"
    >
      {issued ? <InvitationLinkCard issued={issued} /> : null}
      {revokeSuccess ? <InvitationRevokedNotice email={revokeSuccess} /> : null}
    </div>
  );
}

export function InvitationCreateRegion({
  organizationId,
}: {
  organizationId: string;
}) {
  const { issued, revokeSuccess } = useInvitationsPanel();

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
      <InvitationResultColumn issued={issued} revokeSuccess={revokeSuccess} />
    </div>
  );
}
