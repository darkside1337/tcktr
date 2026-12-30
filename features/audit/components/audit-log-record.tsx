import Link from "next/link";
import { useTranslations } from "next-intl";
import {
  AUDIT_LOG_PAGE_SIZE,
  buildAuditLogHref,
  freshAuditLogHref,
  hasAuditLogFilters,
  type AuditLogFilters,
} from "@/features/audit/schemas";
import type {
  AuditActor,
  OrganizationAuditLogPage,
} from "@/features/audit/domain";
import { QueuePagination } from "@/features/tickets/components/queue-pagination";
import { AuditLogTable } from "./audit-log-table";
import { AuditLogEmpty, AuditLogFilteredEmpty } from "./audit-log-states";
import {
  workspacePath,
  type WorkspaceMode,
} from "@/lib/routing/workspace-mode";

// Presentational alias: the page shape lives in browser-safe domain.ts, never
// the server-only query module.
export type AuditLogRecordPage = OrganizationAuditLogPage;

const REFRESH_LINK =
  "rounded-sm font-medium text-foreground underline-offset-2 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring";

// Newer rows are outside the pinned snapshot, so the only honest action is a
// fresh snapshot: keep the filters, drop the boundary and the page.
function NewerEvents({
  organizationSlug,
  filters,
  mode,
}: {
  organizationSlug: string;
  filters: AuditLogFilters;
  mode: WorkspaceMode;
}) {
  const t = useTranslations("Audit");
  return (
    <div
      data-audit-newer
      className="border-b border-border bg-surface-container px-4 py-2 text-[13px] leading-5"
    >
      <Link
        href={freshAuditLogHref(organizationSlug, filters, {}, mode)}
        prefetch={false}
        className={REFRESH_LINK}
      >
        {t("newerEvents")}
      </Link>
    </div>
  );
}

// The record region: empty and filtered-empty replace the table; a populated
// log keeps the pager outside it and the footnote under both.
export function AuditLogRecord({
  organizationSlug,
  filters,
  page,
  mode = "real",
}: {
  organizationSlug: string;
  filters: AuditLogFilters;
  page: AuditLogRecordPage;
  mode?: WorkspaceMode;
}) {
  const t = useTranslations("Audit");
  const newer = page.hasNewer ? (
    <NewerEvents
      organizationSlug={organizationSlug}
      filters={filters}
      mode={mode}
    />
  ) : null;

  if (page.entries.length === 0) {
    if (!hasAuditLogFilters(filters)) {
      return (
        <>
          {newer}
          <AuditLogEmpty />
        </>
      );
    }
    const actor: AuditActor | undefined = page.actors.find(
      (option) => option.userId === filters.actor,
    )?.actor;
    return (
      <>
        {newer}
        <AuditLogFilteredEmpty
          filters={filters}
          actor={actor}
          clearHref={workspacePath(mode, organizationSlug, "/audit")}
        />
      </>
    );
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      {newer}
      <div className="min-h-0 flex-1 min-[900px]:overflow-x-auto">
        <AuditLogTable
          entries={page.entries}
          organizationSlug={organizationSlug}
          mode={mode}
        />
      </div>
      <QueuePagination
        total={page.total}
        page={page.page}
        pageCount={page.pageCount}
        pageSize={AUDIT_LOG_PAGE_SIZE}
        hrefForPage={(target) =>
          buildAuditLogHref(
            organizationSlug,
            { ...filters, page: target },
            mode,
          )
        }
      />
      <p className="px-4 pt-3 text-[13px] leading-5 text-muted-foreground">
        {t("footnote")}
      </p>
    </div>
  );
}
