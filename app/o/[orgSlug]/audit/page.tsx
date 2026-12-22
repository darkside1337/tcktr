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
import { requireOrganizationPage } from "@/app/o/[orgSlug]/require-organization-page";

export const dynamic = "force-dynamic";

type AuditLogPageProps = {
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
}: {
  claims: VerifiedClaims;
  organizationId: string;
  organizationSlug: string;
  filters: AuditLogFilters;
}) {
  let page: OrganizationAuditLogPage;
  try {
    page = await listOrganizationAuditLog(claims, organizationId, filters);
  } catch {
    return (
      <AuditLogFailure
        retryHref={buildAuditLogHref(organizationSlug, filters)}
      />
    );
  }

  const lastPage = Math.max(1, page.pageCount);
  if (filters.page > lastPage) {
    redirect(
      buildAuditLogHref(organizationSlug, {
        ...filters,
        asOf: page.asOf ?? filters.asOf,
        page: lastPage,
      }),
    );
  }

  return (
    <AuditLogRecord
      organizationSlug={organizationSlug}
      filters={{ ...filters, asOf: page.asOf ?? filters.asOf }}
      page={page}
    />
  );
}

// P-17. Re-verifies claims, organisation and role independently of the layout
// (ADR-0015): the page owns the role check, the canonical redirect and the
// query, and the layout is never the boundary.
export default async function AuditLogPage({
  params,
  searchParams,
}: AuditLogPageProps) {
  const t = await getTranslations("Audit");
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
      redirect(buildAuditLogHref(organization.slug, { ...filters, asOf }));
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
          />
        </Suspense>
      </section>
    </div>
  );
}
