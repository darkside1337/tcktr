import { RowMenu } from "../../../components/shared/row-menu";
import { ROLE_LABELS } from "../../../lib/permissions/roles";
import {
  deriveInvitationStatus,
  type InvitationStatus,
} from "../domain/invitation";
import type { InvitationListEntry } from "../queries";
import { ResendInvitationButton } from "./resend-invitation-button";

const STATUS: Record<InvitationStatus, { label: string; className: string }> = {
  pending: { label: "Pending", className: "text-muted-foreground" },
  expired: { label: "Expired", className: "text-disabled" },
  accepted: { label: "Accepted", className: "text-success" },
  revoked: { label: "Revoked", className: "text-disabled" },
};

const invitationDateFormatter = new Intl.DateTimeFormat("en-GB", {
  day: "numeric",
  month: "short",
  year: "numeric",
  timeZone: "UTC",
});

function formatDate(value: string): string {
  return invitationDateFormatter.format(new Date(value));
}

type InvitationRowProps = {
  invitation: InvitationListEntry;
};

// One 64px admin row on the shared six-column grid. Below 900px it stacks with
// visually hidden cell labels; in the phone layout its action menu becomes a
// sheet. The row knows an invitation, not a query or an action implementation.
export function InvitationRow({ invitation }: InvitationRowProps) {
  const status = deriveInvitationStatus(invitation);
  const statusStyle = STATUS[status];
  const actionable = status === "pending" || status === "expired";
  const revokeReasonId = `invitation-${invitation.id}-revoke-reason`;

  return (
    <li className="relative border-b border-border bg-card last:border-b-0">
      <div
        data-invitation-row
        style={{ gridTemplateColumns: "var(--admin-grid)" }}
        className="flex flex-col gap-1 py-3 pr-14 pl-4 text-[13px] leading-5 text-muted-foreground min-[900px]:grid min-[900px]:h-16 min-[900px]:items-center min-[900px]:gap-4 min-[900px]:py-0 min-[900px]:pr-4"
      >
        <span className="min-w-0 font-medium break-words text-foreground">
          <span className="sr-only">Recipient: </span>
          {invitation.email}
        </span>
        <span>
          <span className="sr-only">Role: </span>
          {ROLE_LABELS[invitation.role]}
        </span>
        <span className={`${statusStyle.className} font-medium`}>
          <span className="sr-only">Status: </span>
          {statusStyle.label}
        </span>
        <span>
          <span className="sr-only">Sent: </span>
          <time dateTime={invitation.createdAt}>
            {formatDate(invitation.createdAt)}
          </time>
        </span>
        <span>
          <span className="sr-only">Expires: </span>
          <time dateTime={invitation.expiresAt}>
            {formatDate(invitation.expiresAt)}
          </time>
        </span>

        {actionable ? (
          <div className="absolute top-2 right-2 min-[900px]:static min-[900px]:col-start-6 min-[900px]:row-start-1 min-[900px]:justify-self-end">
            <RowMenu label={`Actions for ${invitation.email}`}>
              <ResendInvitationButton
                invitation={{
                  id: invitation.id,
                  email: invitation.email,
                  role: invitation.role,
                }}
              />
              {status === "pending" ? (
                <>
                  <button
                    type="button"
                    aria-disabled="true"
                    aria-describedby={revokeReasonId}
                    className="flex h-9 w-full cursor-not-allowed items-center rounded-md px-2 text-left text-sm text-disabled"
                  >
                    Revoke
                  </button>
                  <span
                    id={revokeReasonId}
                    className="block px-2 pb-1 text-[13px] leading-5 text-muted-foreground"
                  >
                    Revoking an invitation arrives in a later release.
                  </span>
                </>
              ) : null}
            </RowMenu>
          </div>
        ) : null}
      </div>
    </li>
  );
}
