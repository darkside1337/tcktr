import type { OrganizationAuditLogEntry } from "@/features/audit/domain";
import { AuditRow } from "./audit-row";

const COLUMNS = ["Actor", "Action", "Target", "Time"] as const;

// The record is a real table carrying the explicit ARIA roles the contract
// names: one table, a hidden caption, header and body rowgroups, rows,
// column headers and cells. The pager lives outside this component.
export function AuditLogTable({
  entries,
  organizationSlug,
}: {
  entries: readonly OrganizationAuditLogEntry[];
  organizationSlug: string;
}) {
  return (
    <table
      role="table"
      aria-label="Audit log"
      data-audit-table
      className="w-full border-collapse text-[13px] leading-5"
    >
      <caption className="sr-only">
        Membership and invitation changes, newest first.
      </caption>
      <thead role="rowgroup">
        <tr
          role="row"
          className="border-b border-border bg-surface-container text-start font-semibold text-muted-foreground"
        >
          {COLUMNS.map((column) => (
            <th
              key={column}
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
          />
        ))}
      </tbody>
    </table>
  );
}
