import Link from "next/link";
import { formatRelativeTime } from "@/lib/time/relative-time";
import {
  describeAuditLogAction,
  type OrganizationAuditLogEntry,
} from "@/features/audit/domain";

const CELL =
  "block min-w-0 max-md:py-0.5 md:table-cell md:px-4 md:align-middle";

const LINK =
  "rounded-sm text-foreground underline-offset-2 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring";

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
  const membersHref = `/o/${organizationSlug}/members`;
  const targetHref =
    entry.targetKind === "invitation"
      ? `/o/${organizationSlug}/invitations`
      : membersHref;

  return (
    <tr
      role="row"
      data-audit-row
      className="max-md:mx-4 max-md:mb-2 max-md:block max-md:rounded-xl max-md:border max-md:border-border max-md:bg-card max-md:p-4 md:h-16 md:border-b md:border-border md:last:border-b-0"
    >
      <td role="cell" className={CELL}>
        <span className="sr-only">Actor: </span>
        {entry.actorName === "System" ? (
          <span className="text-foreground">System</span>
        ) : (
          <Link href={membersHref} className={LINK}>
            {entry.actorName}
          </Link>
        )}
      </td>
      <td role="cell" className={CELL}>
        <span className="sr-only">Action: </span>
        <span className="text-foreground">
          {describeAuditLogAction(entry.eventType)}
        </span>
      </td>
      <td role="cell" className={CELL}>
        <span className="sr-only">Target: </span>
        <Link href={targetHref} className={LINK}>
          {entry.targetLabel}
        </Link>
      </td>
      <td role="cell" className={CELL}>
        <span className="sr-only">Time: </span>
        <time
          dateTime={entry.createdAt}
          className="tabular-nums whitespace-nowrap text-muted-foreground"
        >
          {formatRelativeTime(entry.createdAt)}
        </time>
      </td>
    </tr>
  );
}
