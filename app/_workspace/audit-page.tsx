import { Suspense } from "react";
import { redirect } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { PageHeader } from "@/components/shared/page-header";
import { AuditLogAccessDenied } from "@/features/audit/components/audit-log-access-denied";
import { AuditLogRecord } from "@/features/audit/components/audit-log-record";
import {
  AuditLogFailure,
  AuditLogLoading,
} from "@/features/audit/components/audit-log-states";
import { AuditLogToolbar } from "@/features/audit/components/audit-log-toolbar";
import {
  listOrganizationAuditLog,
  listOrganizationAuditLogActors,
  resolveOrganizationAuditLogAsOf,
  type OrganizationAuditLogActor,
  type OrganizationAuditLogPage,
} from "@/features/audit/queries";
import {
  buildAuditLogHref,
  parseAuditLogAsOf,
  parseAuditLogSearchParams,
  type AuditLogFilters,
} from "@/features/audit/schemas";
import { isAdministratorRole, isStaffRole } from "@/lib/permissions/roles";
import type { VerifiedClaims } from "@/lib/db/with-user-transaction";
import { requireWorkspaceOrganizationPage } from "@/app/_workspace/guards";
import {
  workspacePath,
  type WorkspaceMode,
} from "@/lib/routing/workspace-mode";

export const dynamic = "force-dynamic";

type AuditLogPageProps = {
  mode: WorkspaceMode;
  params: Promise<{ orgSlug: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

// Only the rows stream: the header, the filter form and the record shell render
// from the URL first, so a navigation never blanks the context the reader set.
async function AuditLogEntries({
  claims,
  organizationId,
  organizationSlug,
  filters,
  mode,
}: {
  claims: VerifiedClaims;
  organizationId: string;
  organizationSlug: string;
  filters: AuditLogFilters;
  mode: WorkspaceMode;
}) {
  let page: OrganizationAuditLogPage;
  try {
    page = await listOrganizationAuditLog(claims, organizationId, filters);
  } catch {
    return (
      <AuditLogFailure
        retryHref={buildAuditLogHref(organizationSlug, filters, mode)}
      />
    );
  }

  const lastPage = Math.max(1, page.pageCount);
  if (filters.page > lastPage) {
    redirect(
      buildAuditLogHref(
        organizationSlug,
        {
          ...filters,
          asOf: page.asOf ?? filters.asOf,
          page: lastPage,
        },
        mode,
      ),
    );
  }

  return (
    <AuditLogRecord
      organizationSlug={organizationSlug}
      filters={{ ...filters, asOf: page.asOf ?? filters.asOf }}
      page={page}
      mode={mode}
    />
  );
}

// P-17. Re-verifies claims, organisation and role independently of the layout
// (ADR-0015): the page owns the role check, the canonical redirect and the
// query, and the layout is never the boundary.
export async function WorkspaceAuditLogPage({
  mode,
  params,
  searchParams,
}: AuditLogPageProps) {
  const t = await getTranslations("Audit");
  const [{ orgSlug }, rawSearchParams] = await Promise.all([
    params,
    searchParams,
  ]);

  const { claims, organization, role } = await requireWorkspaceOrganizationPage(
    mode,
    orgSlug,
    {
      path: "/audit",
      searchParams: rawSearchParams,
      loginNext: workspacePath(mode, orgSlug, "/audit"),
    },
  );

  if (!isAdministratorRole(role)) {
    return (
      <AuditLogAccessDenied
        organizationName={organization.name}
        organizationSlug={organization.slug}
        isAgent={isStaffRole(role)}
        mode={mode}
      />
    );
  }

  const filters = parseAuditLogSearchParams(rawSearchParams);

  // First load (or a filter change) has no boundary: pin the newest
  // (created_at, id) into the URL so every later page reads the same snapshot.
  if (!filters.asOf) {
    let asOf: string | null = null;
    try {
      asOf = await resolveOrganizationAuditLogAsOf(claims, organization.id);
    } catch {
      asOf = null; // The record query owns the failure state.
    }
    // Only redirect to a boundary the parser will accept next time; anything
    // else would redirect forever.
    if (asOf && parseAuditLogAsOf(asOf)) {
      redirect(
        buildAuditLogHref(organization.slug, { ...filters, asOf }, mode),
      );
    }
  }

  let actors: OrganizationAuditLogActor[] = [];
  try {
    actors = await listOrganizationAuditLogActors(
      claims,
      organization.id,
      filters,
    );
  } catch {
    actors = [];
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-6 p-4 md:gap-8 md:p-8">
      <PageHeader title={t("title")} />

      <section
        aria-labelledby="audit-heading"
        className="flex min-h-0 flex-1 flex-col overflow-hidden rounded-xl border border-border bg-card max-md:-mx-4 max-md:rounded-none max-md:border-x-0 max-md:border-b-0"
      >
        <h2 id="audit-heading" className="sr-only">
          {t("entriesHeading")}
        </h2>

        <AuditLogToolbar
          organizationSlug={organization.slug}
          filters={filters}
          actors={actors}
        />

        <Suspense fallback={<AuditLogLoading />}>
          <AuditLogEntries
            claims={claims}
            organizationId={organization.id}
            organizationSlug={organization.slug}
            filters={filters}
            mode={mode}
          />
        </Suspense>
      </section>
    </div>
  );
}
