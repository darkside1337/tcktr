import { redirect } from "next/navigation";
import { PageHeader } from "../../../../components/shared/page-header";
import { AuditLogAccessDenied } from "../../../../features/audit/components/audit-log-access-denied";
import { AuditLogRecord } from "../../../../features/audit/components/audit-log-record";
import { AuditLogFailure } from "../../../../features/audit/components/audit-log-states";
import { AuditLogToolbar } from "../../../../features/audit/components/audit-log-toolbar";
import {
  listOrganizationAuditLog,
  type OrganizationAuditLogPage,
} from "../../../../features/audit/queries";
import {
  buildAuditLogHref,
  parseAuditLogSearchParams,
} from "../../../../features/audit/schemas";
import {
  isAdministratorRole,
  isStaffRole,
} from "../../../../lib/permissions/roles";
import { requireOrganizationPage } from "../require-organization-page";

export const dynamic = "force-dynamic";

type AuditLogPageProps = {
  params: Promise<{ orgSlug: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

// P-17. Re-verifies claims, organisation and role independently of the layout
// (ADR-0015): the page owns the role check, the canonical redirect and the
// query, and the layout is never the boundary.
export default async function AuditLogPage({
  params,
  searchParams,
}: AuditLogPageProps) {
  const [{ orgSlug }, rawSearchParams] = await Promise.all([
    params,
    searchParams,
  ]);

  const { claims, organization, role } = await requireOrganizationPage(
    orgSlug,
    {
      path: "/audit",
      searchParams: rawSearchParams,
      // The shared layout redirects a signed-out visit to the tickets path
      // (a known limit); this page keeps its own defensive audit next.
      loginNext: `/o/${orgSlug}/audit`,
    },
  );

  if (!isAdministratorRole(role)) {
    return (
      <AuditLogAccessDenied
        organizationName={organization.name}
        organizationSlug={organization.slug}
        isAgent={isStaffRole(role)}
      />
    );
  }

  const filters = parseAuditLogSearchParams(rawSearchParams);

  let page: OrganizationAuditLogPage;
  try {
    page = await listOrganizationAuditLog(claims, organization.id, filters);
  } catch {
    // redirect()/notFound() stay outside this catch: only the query fails here.
    return (
      <AuditLogFailure
        retryHref={buildAuditLogHref(organization.slug, filters)}
      />
    );
  }

  const lastPage = Math.max(1, page.pageCount);
  if (filters.page > lastPage) {
    redirect(
      buildAuditLogHref(organization.slug, { ...filters, page: lastPage }),
    );
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-6 p-4 md:gap-8 md:p-8">
      <PageHeader title="Audit log" />

      <section
        aria-labelledby="audit-heading"
        className="flex min-h-0 flex-1 flex-col overflow-hidden rounded-xl border border-border bg-card max-md:-mx-4 max-md:rounded-none max-md:border-x-0 max-md:border-b-0"
      >
        <h2 id="audit-heading" className="sr-only">
          Audit log entries
        </h2>

        <AuditLogToolbar
          organizationSlug={organization.slug}
          filters={filters}
          actors={page.actors}
        />

        <AuditLogRecord
          organizationSlug={organization.slug}
          filters={filters}
          page={page}
        />
      </section>
    </div>
  );
}
