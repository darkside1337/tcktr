import { RowMenu } from "@/components/shared/row-menu";
import { DELETED_DISPLAY_NAME } from "@/features/account/domain";
import {
  MEMBER_STATUS_LABELS,
  canChangeMemberRole,
  canChangeMemberStatus,
} from "@/features/members/domain";
import type { MemberListEntry } from "@/features/members/queries";
import type {
  MembershipStatus,
  OrganizationRole,
} from "@/lib/permissions/roles";
import { ROLE_LABELS } from "@/lib/permissions/roles";
import {
  OWNER_PROTECTION_COPY,
  REMOVED_RESTORE_COPY,
} from "./member-action-copy";
import { MemberRowActions } from "./member-row-actions";

const STATUS_CLASS: Record<MembershipStatus, string> = {
  active: "text-success",
  suspended: "text-error",
  removed: "text-disabled",
  deleted_user: "text-disabled",
};

const memberDateFormatter = new Intl.DateTimeFormat("en-GB", {
  day: "numeric",
  month: "short",
  year: "numeric",
  timeZone: "UTC",
});

function formatDate(value: string): string {
  return memberDateFormatter.format(new Date(value));
}

type MemberRowProps = {
  member: MemberListEntry;
  viewerRole: OrganizationRole;
};

// One 64px admin row on the shared six-column grid. Below 900px it becomes a
// stacked record card with a compact labelled meta line, and the shared
// RowMenu becomes a sheet. The row renders only legal actions for the viewer
// and never shows an email address.
export function MemberRow({ member, viewerRole }: MemberRowProps) {
  const deleted = member.status === "deleted_user";
  const displayName = deleted ? DELETED_DISPLAY_NAME : member.displayName;
  const actor = { role: viewerRole, status: "active" as const };
  const target = { role: member.role, status: member.status };
  const activeOwner = member.role === "owner" && member.status === "active";

  const nextRole: "admin" | "agent" | null =
    member.role === "agent"
      ? "admin"
      : member.role === "admin"
        ? "agent"
        : null;
  const canChangeRole =
    !deleted && nextRole !== null && canChangeMemberRole(actor, target);
  const canSuspend =
    !deleted && canChangeMemberStatus(actor, target, "suspend");
  const canRemove = !deleted && canChangeMemberStatus(actor, target, "remove");
  const canReactivate =
    !deleted && canChangeMemberStatus(actor, target, "reactivate");
  const hasActions = canChangeRole || canSuspend || canRemove || canReactivate;

  return (
    <li className="rounded-xl border border-border bg-card min-[900px]:rounded-none min-[900px]:border-x-0 min-[900px]:border-t-0 min-[900px]:border-b min-[900px]:border-border min-[900px]:last:border-b-0">
      <div
        data-member-row
        style={{ gridTemplateColumns: "var(--admin-grid)" }}
        className="relative flex flex-col gap-2 rounded-xl p-4 text-[13px] leading-5 text-muted-foreground min-[900px]:grid min-[900px]:h-16 min-[900px]:items-center min-[900px]:gap-4 min-[900px]:rounded-none min-[900px]:p-0 min-[900px]:pr-4 min-[900px]:pl-4"
      >
        <span className="min-w-0 pr-12 font-medium break-words text-foreground min-[900px]:pr-0">
          <span className="sr-only">Member: </span>
          {displayName}
          {activeOwner ? (
            <span className="mt-0.5 block text-[13px] leading-5 font-normal text-muted-foreground">
              {OWNER_PROTECTION_COPY}
            </span>
          ) : null}
          {member.status === "removed" ? (
            <span className="mt-0.5 block text-[13px] leading-5 font-normal text-muted-foreground">
              {REMOVED_RESTORE_COPY}
            </span>
          ) : null}
        </span>
        <div className="flex flex-wrap items-center gap-x-1.5 gap-y-1 min-[900px]:contents">
          <span className="whitespace-nowrap">
            <span className="sr-only">Role: </span>
            {ROLE_LABELS[member.role]}
          </span>
          <span aria-hidden="true" className="text-disabled min-[900px]:hidden">
            ·
          </span>
          <span
            className={`${STATUS_CLASS[member.status]} font-medium whitespace-nowrap`}
          >
            <span className="sr-only">Status: </span>
            {MEMBER_STATUS_LABELS[member.status]}
          </span>
          <span aria-hidden="true" className="text-disabled min-[900px]:hidden">
            ·
          </span>
          <span className="whitespace-nowrap">
            <span className="min-[900px]:sr-only">Added </span>
            <time dateTime={member.createdAt}>
              {formatDate(member.createdAt)}
            </time>
          </span>
          <span aria-hidden="true" className="text-disabled min-[900px]:hidden">
            ·
          </span>
          <span className="whitespace-nowrap">
            <span className="min-[900px]:sr-only">Last active </span>
            <time dateTime={member.profileUpdatedAt}>
              {formatDate(member.profileUpdatedAt)}
            </time>
          </span>
        </div>

        {hasActions ? (
          <div className="absolute top-2 right-2 min-[900px]:static min-[900px]:col-start-6 min-[900px]:row-start-1 min-[900px]:justify-self-end">
            <RowMenu label={`Actions for ${displayName}`}>
              <MemberRowActions
                member={{
                  membershipId: member.membershipId,
                  displayName,
                  role: member.role,
                  status: member.status,
                }}
                nextRole={nextRole}
                canChangeRole={canChangeRole}
                canSuspend={canSuspend}
                canRemove={canRemove}
                canReactivate={canReactivate}
              />
            </RowMenu>
          </div>
        ) : null}
      </div>
    </li>
  );
}
