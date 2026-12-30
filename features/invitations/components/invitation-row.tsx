import { useLocale, useTranslations } from "next-intl";
import { RowMenu } from "@/components/shared/row-menu";
import {
  INVITATION_STATUS_KEYS,
  deriveInvitationStatus,
  type InvitationStatus,
} from "@/features/invitations/domain/invitation";
import type { InvitationListEntry } from "@/features/invitations/queries";
import { LtrIsolate, isolateLtrOnRtl } from "@/lib/i18n/bidi";
import { formatUtcShortDate } from "@/lib/i18n/format";
import { isRtlLocale } from "@/lib/i18n/locale";
import { ROLE_LABEL_KEYS } from "@/lib/permissions/roles";
import { ResendInvitationButton } from "./resend-invitation-button";
import { RevokeInvitationButton } from "./revoke-invitation-button";

const STATUS_CLASS: Record<InvitationStatus, string> = {
  pending: "text-muted-foreground",
  expired: "text-disabled",
  accepted: "text-success",
  revoked: "text-disabled",
};

type InvitationRowProps = {
  invitation: InvitationListEntry;
  readOnly?: boolean;
};

// One 64px admin row on the shared six-column grid. Below 900px it becomes a
// stacked record card with a compact labelled meta line; in the phone layout
// its action menu becomes a sheet. The row knows an invitation, not a query or
// an action implementation.
export function InvitationRow({
  invitation,
  readOnly = false,
}: InvitationRowProps) {
  const t = useTranslations();
  const locale = useLocale();
  const rtl = isRtlLocale(locale);
  const status = deriveInvitationStatus(invitation);
  const statusClass = STATUS_CLASS[status];
  const actionable = status === "pending" || status === "expired";

  return (
    <li className="rounded-xl border border-border bg-card min-[900px]:rounded-none min-[900px]:border-x-0 min-[900px]:border-t-0 min-[900px]:border-b min-[900px]:border-border min-[900px]:last:border-b-0">
      <div
        data-invitation-row
        style={{ gridTemplateColumns: "var(--admin-grid)" }}
        className="relative flex flex-col gap-2 rounded-xl p-4 text-[13px] leading-5 text-muted-foreground min-[900px]:grid min-[900px]:h-16 min-[900px]:items-center min-[900px]:gap-4 min-[900px]:rounded-none min-[900px]:p-0 min-[900px]:pe-4 min-[900px]:ps-4"
      >
        <span className="min-w-0 pe-12 font-medium break-words text-foreground min-[900px]:pe-0">
          <span className="sr-only">{t("Invitations.row.recipientLabel")}</span>
          {rtl ? <LtrIsolate>{invitation.email}</LtrIsolate> : invitation.email}
        </span>
        <div className="flex flex-wrap items-center gap-x-1.5 gap-y-1 min-[900px]:contents">
          <span className="whitespace-nowrap">
            <span className="sr-only">{t("Invitations.row.roleLabel")}</span>
            {t(ROLE_LABEL_KEYS[invitation.role])}
          </span>
          <span aria-hidden="true" className="text-disabled min-[900px]:hidden">
            ·
          </span>
          <span className={`${statusClass} font-medium whitespace-nowrap`}>
            <span className="sr-only">{t("Invitations.row.statusLabel")}</span>
            {t(INVITATION_STATUS_KEYS[status])}
          </span>
          <span aria-hidden="true" className="text-disabled min-[900px]:hidden">
            ·
          </span>
          <span className="whitespace-nowrap">
            <span className="min-[900px]:sr-only">
              {t("Invitations.table.sent")}{" "}
            </span>
            <time dateTime={invitation.createdAt}>
              {formatUtcShortDate(invitation.createdAt, locale)}
            </time>
          </span>
          <span aria-hidden="true" className="text-disabled min-[900px]:hidden">
            ·
          </span>
          <span className="whitespace-nowrap">
            <span className="min-[900px]:sr-only">
              {t("Invitations.table.expires")}{" "}
            </span>
            <time dateTime={invitation.expiresAt}>
              {formatUtcShortDate(invitation.expiresAt, locale)}
            </time>
          </span>
        </div>

        {actionable && !readOnly ? (
          <div className="absolute top-2 end-2 min-[900px]:static min-[900px]:col-start-6 min-[900px]:row-start-1 min-[900px]:justify-self-end">
            <RowMenu
              label={t("Invitations.row.actions", {
                email: isolateLtrOnRtl(invitation.email, rtl),
              })}
            >
              <ResendInvitationButton
                invitation={{
                  id: invitation.id,
                  email: invitation.email,
                  role: invitation.role,
                }}
              />
              <RevokeInvitationButton
                invitation={{
                  id: invitation.id,
                  email: invitation.email,
                }}
              />
            </RowMenu>
          </div>
        ) : null}
      </div>
    </li>
  );
}
