import { useTranslations } from "next-intl";
import type { OrganizationAuditLogEntry } from "@/features/audit/domain";
import { AuditRow } from "./audit-row";
import type { WorkspaceMode } from "@/lib/routing/workspace-mode";

// The record is a real table carrying the explicit ARIA roles the contract
// names: one table, a hidden caption, header and body rowgroups, rows,
// column headers and cells. The pager lives outside this component.
export function AuditLogTable({
  entries,
  organizationSlug,
  mode = "real",
}: {
  entries: readonly OrganizationAuditLogEntry[];
  organizationSlug: string;
  mode?: WorkspaceMode;
}) {
  const t = useTranslations("Audit");
  const columns = [
    ["actor", t("table.columns.actor")],
    ["action", t("table.columns.action")],
    ["target", t("table.columns.target")],
    ["time", t("table.columns.time")],
  ] as const;

  return (
    <table
      role="table"
      aria-label={t("title")}
      data-audit-table
      className="w-full border-collapse text-[13px] leading-5"
    >
      <caption className="sr-only">{t("table.caption")}</caption>
      <thead role="rowgroup">
        <tr
          role="row"
          className="border-b border-border bg-surface-container text-start font-semibold text-muted-foreground"
        >
          {columns.map(([id, column]) => (
            <th
              key={id}
              role="columnheader"
              scope="col"
              className="h-10 px-4 max-md:sr-only"
            >
              {column}
            </th>
          ))}
        </tr>
      </thead>
      <tbody role="rowgroup">
        {entries.map((entry) => (
          <AuditRow
            key={entry.id}
            entry={entry}
            organizationSlug={organizationSlug}
            mode={mode}
          />
        ))}
      </tbody>
    </table>
  );
}
