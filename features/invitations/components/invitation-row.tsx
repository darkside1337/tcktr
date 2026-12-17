import { RowMenu } from "../../../components/shared/row-menu";
import { ROLE_LABELS } from "../../../lib/permissions/roles";
import {
  deriveInvitationStatus,
  type InvitationStatus,
} from "../domain/invitation";
import type { InvitationListEntry } from "../queries";
import { ResendInvitationButton } from "./resend-invitation-button";
import { RevokeInvitationButton } from "./revoke-invitation-button";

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

// One 64px admin row on the shared six-column grid. Below 900px it becomes a
// stacked record card with a compact labelled meta line; in the phone layout
// its action menu becomes a sheet. The row knows an invitation, not a query or
// an action implementation.
export function InvitationRow({ invitation }: InvitationRowProps) {
  const status = deriveInvitationStatus(invitation);
  const statusStyle = STATUS[status];
  const actionable = status === "pending" || status === "expired";

  return (
    <li className="rounded-xl border border-border bg-card min-[900px]:rounded-none min-[900px]:border-x-0 min-[900px]:border-t-0 min-[900px]:border-b min-[900px]:border-border min-[900px]:last:border-b-0">
      <div
        data-invitation-row
        style={{ gridTemplateColumns: "var(--admin-grid)" }}
        className="relative flex flex-col gap-2 rounded-xl p-4 text-[13px] leading-5 text-muted-foreground min-[900px]:grid min-[900px]:h-16 min-[900px]:items-center min-[900px]:gap-4 min-[900px]:rounded-none min-[900px]:p-0 min-[900px]:pr-4 min-[900px]:pl-4"
      >
        <span className="min-w-0 pr-12 font-medium break-words text-foreground min-[900px]:pr-0">
          <span className="sr-only">Recipient: </span>
          {invitation.email}
        </span>
        <div className="flex flex-wrap items-center gap-x-1.5 gap-y-1 min-[900px]:contents">
          <span className="whitespace-nowrap">
            <span className="sr-only">Role: </span>
            {ROLE_LABELS[invitation.role]}
          </span>
          <span aria-hidden="true" className="text-disabled min-[900px]:hidden">
            ·
          </span>
          <span
            className={`${statusStyle.className} font-medium whitespace-nowrap`}
          >
            <span className="sr-only">Status: </span>
            {statusStyle.label}
          </span>
          <span aria-hidden="true" className="text-disabled min-[900px]:hidden">
            ·
          </span>
          <span className="whitespace-nowrap">
            <span className="min-[900px]:sr-only">Sent </span>
            <time dateTime={invitation.createdAt}>
              {formatDate(invitation.createdAt)}
            </time>
          </span>
          <span aria-hidden="true" className="text-disabled min-[900px]:hidden">
            ·
          </span>
          <span className="whitespace-nowrap">
            <span className="min-[900px]:sr-only">Expires </span>
            <time dateTime={invitation.expiresAt}>
              {formatDate(invitation.expiresAt)}
            </time>
          </span>
        </div>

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
                <RevokeInvitationButton
                  invitation={{
                    id: invitation.id,
                    email: invitation.email,
                  }}
                />
              ) : null}
            </RowMenu>
          </div>
        ) : null}
      </div>
    </li>
  );
}
