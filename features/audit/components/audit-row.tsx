import Link from "next/link";
import { useLocale, useTranslations } from "next-intl";
import { formatRelativeTimeLabel } from "@/lib/i18n/format";
import { directionForIntlLocale } from "@/lib/i18n/locale";
import {
  auditActorLabel,
  describeAuditLogAction,
  describeAuditLogTarget,
  type AuditTarget,
  type OrganizationAuditLogEntry,
} from "@/features/audit/domain";
import type { MessageTranslator } from "@/lib/i18n/error-message";

const CELL =
  "block min-w-0 max-md:py-0.5 md:table-cell md:px-4 md:align-middle";

const LINK =
  "rounded-sm text-foreground underline-offset-2 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring";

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
}: {
  entry: OrganizationAuditLogEntry;
  organizationSlug: string;
}) {
  const t = useTranslations();
  const translate: MessageTranslator = (key, values) => t(key, values);
  const locale = useLocale();
  const rtl = directionForIntlLocale(locale) === "rtl";
  const membersHref = `/o/${organizationSlug}/members`;
  const targetHref =
    entry.target.kind === "invitation"
      ? `/o/${organizationSlug}/invitations`
      : membersHref;
  const actorLabel = auditActorLabel(entry.actor, translate);
  const targetLabel = describeAuditLogTarget(entry.target, translate, rtl);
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
      <td role="cell" className={CELL}>
        <span className="sr-only">{t("Audit.table.cellLabels.actor")}</span>
        {entry.actor.kind === "system" ? (
          <span className="text-foreground">{actorLabel}</span>
        ) : (
          <Link
            href={membersHref}
            dir={rtl && entry.actor.kind === "user" ? "auto" : undefined}
            className={`${LINK} [unicode-bidi:isolate]`}
          >
            {actorLabel}
          </Link>
        )}
      </td>
      <td role="cell" className={CELL}>
        <span className="sr-only">{t("Audit.table.cellLabels.action")}</span>
        <span className="text-foreground">
          {describeAuditLogAction(entry.eventType, translate)}
        </span>
      </td>
      <td role="cell" className={CELL}>
        <span className="sr-only">{t("Audit.table.cellLabels.target")}</span>
        <Link
          href={targetHref}
          dir={auditTargetDirection(entry.target, rtl)}
          className={`${LINK} [unicode-bidi:isolate]`}
        >
          {targetLabel}
        </Link>
      </td>
      <td role="cell" className={CELL}>
        <span className="sr-only">{t("Audit.table.cellLabels.time")}</span>
        <time
          dateTime={entry.createdAt}
          className="tabular-nums whitespace-nowrap text-muted-foreground"
        >
          {time}
        </time>
      </td>
    </tr>
  );
}
