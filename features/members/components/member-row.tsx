import { useLocale, useTranslations } from "next-intl";
import { RowMenu } from "@/components/shared/row-menu";
import {
  MEMBER_STATUS_KEYS,
  canChangeMemberRole,
  canChangeMemberStatus,
} from "@/features/members/domain";
import type { MemberListEntry } from "@/features/members/queries";
import { BIDI_ISOLATE, isolateAutoOnRtl } from "@/lib/i18n/bidi";
import { formatUtcShortDate } from "@/lib/i18n/format";
import { isRtlLocale } from "@/lib/i18n/locale";
import type {
  MembershipStatus,
  OrganizationRole,
} from "@/lib/permissions/roles";
import { ROLE_LABEL_KEYS } from "@/lib/permissions/roles";
import { MemberRowActions } from "./member-row-actions";

const STATUS_CLASS: Record<MembershipStatus, string> = {
  active: "text-success",
  suspended: "text-error",
  removed: "text-disabled",
  deleted_user: "text-disabled",
};

type MemberRowProps = {
  member: MemberListEntry;
  viewerRole: OrganizationRole;
  readOnly?: boolean;
};

// One 64px admin row on the shared six-column grid. Below 900px it becomes a
// stacked record card with a compact labelled meta line, and the shared
// RowMenu becomes a sheet. The row renders only legal actions for the viewer
// and never shows an email address.
export function MemberRow({
  member,
  viewerRole,
  readOnly = false,
}: MemberRowProps) {
  const t = useTranslations();
  const locale = useLocale();
  const deleted = member.status === "deleted_user";
  const displayName = deleted ? t("Common.deletedUser") : member.displayName;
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
  const hasActions =
    !readOnly && (canChangeRole || canSuspend || canRemove || canReactivate);

  return (
    <li className="rounded-xl border border-border bg-card min-[900px]:rounded-none min-[900px]:border-x-0 min-[900px]:border-t-0 min-[900px]:border-b min-[900px]:border-border min-[900px]:last:border-b-0">
      <div
        data-member-row
        style={{ gridTemplateColumns: "var(--admin-grid)" }}
        className="relative flex flex-col gap-2 rounded-xl p-4 text-[13px] leading-5 text-muted-foreground min-[900px]:grid min-[900px]:h-16 min-[900px]:items-center min-[900px]:gap-4 min-[900px]:rounded-none min-[900px]:p-0 min-[900px]:pe-4 min-[900px]:ps-4"
      >
        <span className="min-w-0 pe-12 font-medium break-words text-foreground min-[900px]:pe-0">
          <span className="sr-only">{t("Members.row.memberLabel")}</span>
          <span dir="auto" className={BIDI_ISOLATE}>
            {displayName}
          </span>
          {activeOwner ? (
            <span className="mt-0.5 block text-[13px] leading-5 font-normal text-muted-foreground">
              {t("Members.Errors.ownerProtection")}
            </span>
          ) : null}
          {member.status === "removed" ? (
            <span className="mt-0.5 block text-[13px] leading-5 font-normal text-muted-foreground">
              {t("Members.removedRestore")}
            </span>
          ) : null}
        </span>
        <div className="flex flex-wrap items-center gap-x-1.5 gap-y-1 min-[900px]:contents">
          <span className="whitespace-nowrap">
            <span className="sr-only">{t("Members.row.roleLabel")}</span>
            {t(ROLE_LABEL_KEYS[member.role])}
          </span>
          <span aria-hidden="true" className="text-disabled min-[900px]:hidden">
            ·
          </span>
          <span
            className={`${STATUS_CLASS[member.status]} font-medium whitespace-nowrap`}
          >
            <span className="sr-only">{t("Members.row.statusLabel")}</span>
            {t(MEMBER_STATUS_KEYS[member.status])}
          </span>
          <span aria-hidden="true" className="text-disabled min-[900px]:hidden">
            ·
          </span>
          <span className="whitespace-nowrap">
            <span className="min-[900px]:sr-only">
              {t("Members.table.added")}{" "}
            </span>
            <time dateTime={member.createdAt}>
              {formatUtcShortDate(member.createdAt, locale)}
            </time>
          </span>
          <span aria-hidden="true" className="text-disabled min-[900px]:hidden">
            ·
          </span>
          <span className="whitespace-nowrap">
            <span className="min-[900px]:sr-only">
              {t("Members.table.lastActive")}{" "}
            </span>
            <time dateTime={member.profileUpdatedAt}>
              {formatUtcShortDate(member.profileUpdatedAt, locale)}
            </time>
          </span>
        </div>

        {hasActions ? (
          <div className="absolute top-2 end-2 min-[900px]:static min-[900px]:col-start-6 min-[900px]:row-start-1 min-[900px]:justify-self-end">
            <RowMenu
              label={t("Members.row.actions", {
                name: isolateAutoOnRtl(displayName, isRtlLocale(locale)),
              })}
            >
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
