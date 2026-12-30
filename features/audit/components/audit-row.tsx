import type { ReactNode } from "react";
import Link from "next/link";
import { useLocale, useTranslations } from "next-intl";
import { formatRelativeTimeLabel } from "@/lib/i18n/format";
import { isRtlLocale } from "@/lib/i18n/locale";
import {
  actorNeedsIsolation,
  auditActorLabel,
  describeAuditLogAction,
  describeAuditLogTarget,
  type AuditTarget,
  type OrganizationAuditLogEntry,
} from "@/features/audit/domain";
import { BIDI_ISOLATE } from "@/lib/i18n/bidi";
import {
  workspacePath,
  type WorkspaceMode,
} from "@/lib/routing/workspace-mode";

const CELL =
  "block min-w-0 max-md:py-0.5 md:table-cell md:px-4 md:align-middle";

const LINK =
  "rounded-sm text-foreground underline-offset-2 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring";

// Every cell repeats the same labelled wrapper; the label stays in the
// accessibility tree while the visible content is the caller's.
function AuditCell({
  label,
  children,
}: {
  label: string;
  children: ReactNode;
}) {
  return (
    <td role="cell" className={CELL}>
      <span className="sr-only">{label}</span>
      {children}
    </td>
  );
}

// Only a single name/email leaf opts into auto direction. An invitation target
// is a composed "email · role" label, so dir="auto" would let the leading Latin
// email flip the whole label to LTR inside an RTL row.
export function auditTargetDirection(
  target: AuditTarget,
  rtl: boolean,
): "auto" | undefined {
  return rtl && target.kind === "membership" ? "auto" : undefined;
}

// One 64px audit row. Below 900px it stacks as a record card; every cell
// keeps its label in the accessibility tree, and the header row stays
// visually hidden rather than display:none.
export function AuditRow({
  entry,
  organizationSlug,
  mode = "real",
}: {
  entry: OrganizationAuditLogEntry;
  organizationSlug: string;
  mode?: WorkspaceMode;
}) {
  const t = useTranslations();
  const locale = useLocale();
  const rtl = isRtlLocale(locale);
  const membersHref = workspacePath(mode, organizationSlug, "/members");
  const targetHref =
    entry.target.kind === "invitation"
      ? workspacePath(mode, organizationSlug, "/invitations")
      : membersHref;
  const actorLabel = auditActorLabel(entry.actor, t);
  const targetLabel = describeAuditLogTarget(entry.target, t, rtl);
  const time = formatRelativeTimeLabel(
    entry.createdAt,
    t("Common.relativeTime.justNow"),
    locale,
  );

  return (
    <tr
      role="row"
      data-audit-row
      className="max-md:mx-4 max-md:mb-2 max-md:block max-md:rounded-xl max-md:border max-md:border-border max-md:bg-card max-md:p-4 md:h-16 md:border-b md:border-border md:last:border-b-0"
    >
      <AuditCell label={t("Audit.table.cellLabels.actor")}>
        {entry.actor.kind === "system" ? (
          <span className="text-foreground">{actorLabel}</span>
        ) : (
          <Link
            href={membersHref}
            dir={actorNeedsIsolation(entry.actor, rtl) ? "auto" : undefined}
            className={`${LINK} ${BIDI_ISOLATE}`}
          >
            {actorLabel}
          </Link>
        )}
      </AuditCell>
      <AuditCell label={t("Audit.table.cellLabels.action")}>
        <span className="text-foreground">
          {describeAuditLogAction(entry.eventType, t)}
        </span>
      </AuditCell>
      <AuditCell label={t("Audit.table.cellLabels.target")}>
        <Link
          href={targetHref}
          dir={auditTargetDirection(entry.target, rtl)}
          className={`${LINK} ${BIDI_ISOLATE}`}
        >
          {targetLabel}
        </Link>
      </AuditCell>
      <AuditCell label={t("Audit.table.cellLabels.time")}>
        <time
          dateTime={entry.createdAt}
          className="tabular-nums whitespace-nowrap text-muted-foreground"
        >
          {time}
        </time>
      </AuditCell>
    </tr>
  );
}
