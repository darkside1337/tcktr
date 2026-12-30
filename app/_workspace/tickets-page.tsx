import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { Suspense } from "react";
import { getTranslations } from "next-intl/server";
import { PageHeader } from "@/components/shared/page-header";
import { StateSurface } from "@/components/shared/state-surface";
import { buttonVariants } from "@/components/ui/button";
import type { VerifiedClaims } from "@/lib/db/with-user-transaction";
import { isAdministratorRole, isStaffRole } from "@/lib/permissions/roles";
import type { ResolvedOrganization } from "@/lib/tenant/resolve-organization";
import { CountsFreshness } from "@/features/dashboard/components/counts-freshness";
import {
  workspacePath,
  type WorkspaceMode,
} from "@/lib/routing/workspace-mode";
import { requireWorkspaceOrganizationPage } from "@/app/_workspace/guards";
import { JoinedNotice } from "@/features/tickets/components/joined-notice";
import { QueueEmpty } from "@/features/tickets/components/queue-empty";
import { QueueLoading } from "@/features/tickets/components/queue-loading";
import { QueuePagination } from "@/features/tickets/components/queue-pagination";
import { QueueRow } from "@/features/tickets/components/queue-row";
import { QueueToolbar } from "@/features/tickets/components/queue-toolbar";
import { RequestEmpty } from "@/features/tickets/components/request-empty";
import { RequestFailure } from "@/features/tickets/components/request-failure";
import { RequestLoading } from "@/features/tickets/components/request-loading";
import { RequestRow } from "@/features/tickets/components/request-row";
import { RequestToolbar } from "@/features/tickets/components/request-toolbar";
import {
  countTickets,
  getStaffQueueSummaryForClaims,
  listAssignableStaff,
  listTickets,
  type AssigneeOption,
  type StaffQueueSummary,
  type TicketSummary,
} from "@/features/tickets/queries";
import {
  buildQueueHref,
  hasActiveFilters,
  parseQueueSearchParams,
  parseRequestSearchParams,
  QUEUE_PAGE_SIZE,
  type QueueFilters,
  type RequestFilters,
} from "@/features/tickets/schemas";

export const dynamic = "force-dynamic";

type TicketsPageProps = {
  mode: WorkspaceMode;
  params: Promise<{ orgSlug: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

type SearchParams = Record<string, string | string[] | undefined>;

function retryAction(href: string, label: string) {
  return (
    <Link
      href={href}
      className="inline-flex h-9 items-center justify-center rounded-full border border-input px-4 text-[13px] leading-5 font-medium text-foreground hover:bg-muted focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring [@media(pointer:coarse)]:h-11"
    >
      {label}
    </Link>
  );
}

async function QueueFailure({ retryHref }: { retryHref: string }) {
  const t = await getTranslations("Tickets.queue.failure");
  const common = await getTranslations("Common.actions");

  return (
    <div className="flex min-h-[336px] flex-1 items-center justify-center">
      <StateSurface
        size="inline"
        icon="alert"
        title={t("title")}
        explanation={t("explanation")}
        actions={retryAction(retryHref, common("tryAgain"))}
        note={t("note")}
      />
    </div>
  );
}

function DisabledAction({
  id,
  label,
  reason,
  align,
}: {
  id: string;
  label: string;
  reason: string;
  align: "center" | "end";
}) {
  const isEnd = align === "end";

  return (
    <div
      className={
        isEnd
          ? "flex w-full flex-col items-stretch gap-1 md:w-auto md:items-end"
          : "flex w-full flex-col items-center gap-2"
      }
    >
      <button
        type="button"
        aria-disabled="true"
        aria-describedby={id}
        className="inline-flex h-9 cursor-not-allowed items-center justify-center rounded-full border border-border bg-muted px-4 text-[13px] leading-5 font-medium text-disabled [@media(pointer:coarse)]:h-11 max-md:w-full"
      >
        {label}
      </button>
      <p
        id={id}
        className={
          isEnd
            ? "text-center text-[13px] leading-5 text-muted-foreground md:text-end"
            : "text-center text-[13px] leading-5 text-muted-foreground"
        }
      >
        {reason}
      </p>
    </div>
  );
}

async function readSummary(
  claims: VerifiedClaims,
  organizationId: string,
  filters: QueueFilters,
): Promise<TicketSummary | null> {
  try {
    return await countTickets(claims, organizationId, filters);
  } catch {
    return null;
  }
}

async function readStaffQueueSummary(
  claims: VerifiedClaims,
  organizationId: string,
  filters: QueueFilters,
): Promise<StaffQueueSummary | null> {
  try {
    return await getStaffQueueSummaryForClaims(claims, organizationId, filters);
  } catch {
    return null;
  }
}

async function QueueResults({
  claims,
  organizationId,
  organizationSlug,
  filters,
  summary,
  inviteAction,
  mode,
}: {
  claims: VerifiedClaims;
  organizationId: string;
  organizationSlug: string;
  filters: QueueFilters;
  summary: TicketSummary;
  inviteAction: React.ReactNode;
  mode: WorkspaceMode;
}) {
  const retryHref = buildQueueHref(organizationSlug, filters, mode);
  const t = await getTranslations("Tickets.queue");

  let result;
  try {
    result = await listTickets(claims, organizationId, filters, summary);
  } catch {
    return <QueueFailure retryHref={retryHref} />;
  }

  if (result.rows.length === 0) {
    return (
      <QueueEmpty
        variant={hasActiveFilters(filters) ? "no-matches" : "none"}
        clearFiltersHref={buildQueueHref(
          organizationSlug,
          parseQueueSearchParams({}),
          mode,
        )}
        inviteAction={inviteAction}
      />
    );
  }

  return (
    <div className="min-h-0 flex-1" aria-busy="false">
      <h3 id="queue-list-heading" className="sr-only">
        {t("resultsHeading")}
      </h3>
      <ul aria-labelledby="queue-list-heading" className="m-0 list-none p-0">
        {result.rows.map((ticket) => (
          <li key={ticket.id}>
            <QueueRow
              ticket={ticket}
              href={`${workspacePath(
                mode,
                organizationSlug,
                `/tickets/${ticket.number}`,
              )}?from=${encodeURIComponent(
                buildQueueHref(organizationSlug, filters, mode),
              )}`}
            />
          </li>
        ))}
      </ul>
    </div>
  );
}

async function RequestResults({
  claims,
  organizationId,
  organizationSlug,
  filters,
  summary,
  mode,
}: {
  claims: VerifiedClaims;
  organizationId: string;
  organizationSlug: string;
  filters: RequestFilters;
  summary: TicketSummary;
  mode: WorkspaceMode;
}) {
  const retryHref = buildQueueHref(organizationSlug, filters, mode);

  const t = await getTranslations("Tickets.list");

  let result;
  try {
    result = await listTickets(claims, organizationId, filters, summary);
  } catch {
    return <RequestFailure retryHref={retryHref} />;
  }

  if (result.rows.length === 0) {
    return (
      <RequestEmpty
        variant={hasActiveFilters(filters) ? "no-matches" : "none"}
        startHref={workspacePath(mode, organizationSlug, "/tickets/new")}
        clearFiltersHref={buildQueueHref(
          organizationSlug,
          parseRequestSearchParams({}),
          mode,
        )}
      />
    );
  }

  return (
    <div className="min-h-0 flex-1" aria-busy="false">
      <h3 id="requests-list-heading" className="sr-only">
        {t("resultsHeading")}
      </h3>
      <ul aria-labelledby="requests-list-heading" className="m-0 list-none p-0">
        {result.rows.map((ticket) => (
          <RequestRow
            key={ticket.id}
            ticket={ticket}
            href={workspacePath(
              mode,
              organizationSlug,
              `/tickets/${ticket.number}`,
            )}
          />
        ))}
      </ul>
    </div>
  );
}

async function StaffTickets({
  claims,
  resolved,
  searchParams,
  mode,
}: {
  claims: VerifiedClaims;
  resolved: ResolvedOrganization;
  searchParams: SearchParams;
  mode: WorkspaceMode;
}) {
  const filters = parseQueueSearchParams(searchParams);
  const organization = resolved.organization;
  const t = await getTranslations("Tickets.queue");

  if (resolved.requestedSlug !== organization.slug) {
    // The canonical address keeps the whole filter state, not just the slug.
    redirect(buildQueueHref(organization.slug, filters, mode));
  }

  // Two independent reads: the filtered summary paired with its counts
  // revision, and the assignee options. A failed summary read renders the
  // queue failure; a null revision stays silent and a failed staff list hides
  // names.
  const [staffQueue, assignees] = await Promise.all([
    readStaffQueueSummary(claims, organization.id, filters),
    listAssignableStaff(claims, organization.id).catch(
      (): AssigneeOption[] => [],
    ),
  ]);
  const summary = staffQueue?.summary ?? null;
  const countsRevision = staffQueue?.revision ?? null;

  const lastPage = Math.max(summary?.pageCount ?? 1, 1);
  if (summary && filters.page > lastPage) {
    redirect(
      buildQueueHref(organization.slug, { ...filters, page: lastPage }, mode),
    );
  }

  const countLabel = summary
    ? t("count", { count: summary.total })
    : t("unavailable");
  const inviteAction =
    mode === "demo" ? null : isAdministratorRole(resolved.membership.role) ? (
      <Link
        href={workspacePath(mode, organization.slug, "/invitations")}
        className={buttonVariants({
          className: "max-md:w-full [@media(pointer:coarse)]:h-11",
        })}
      >
        {t("inviteCustomer")}
      </Link>
    ) : (
      <DisabledAction
        id="queue-invite-reason"
        label={t("inviteCustomer")}
        reason={t("inviteReason")}
        align="center"
      />
    );

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-8 p-4 max-md:pb-0 md:p-8">
      <Suspense fallback={null}>
        <JoinedNotice audience="staff" organizationName={organization.name} />
      </Suspense>

      <PageHeader title={t("title")} meta={countLabel} />

      {summary && countsRevision ? (
        <CountsFreshness
          organizationSlug={organization.slug}
          revision={countsRevision.revision}
          updatedAt={countsRevision.updatedAt}
          fallbackFocusId="queue-search"
        />
      ) : null}

      <section
        aria-labelledby="queue-heading"
        className="flex min-h-0 flex-1 flex-col overflow-hidden rounded-xl border border-border bg-card max-md:-mx-4 max-md:rounded-none max-md:border-x-0 max-md:border-b-0"
      >
        <h2 id="queue-heading" className="sr-only">
          {t("sectionLabel")}
        </h2>

        <QueueToolbar
          organizationSlug={organization.slug}
          filters={filters}
          assignees={assignees}
        />

        {summary ? (
          <>
            <Suspense
              key={`${filters.q}|${filters.status ?? ""}|${filters.priority ?? ""}|${filters.assignee ?? ""}|${filters.page}`}
              fallback={<QueueLoading />}
            >
              <QueueResults
                claims={claims}
                organizationId={organization.id}
                organizationSlug={organization.slug}
                filters={filters}
                summary={summary}
                inviteAction={inviteAction}
                mode={mode}
              />
            </Suspense>
            <QueuePagination
              total={summary.total}
              page={filters.page}
              pageCount={summary.pageCount}
              pageSize={QUEUE_PAGE_SIZE}
              hrefForPage={(page) =>
                buildQueueHref(organization.slug, { ...filters, page }, mode)
              }
            />
          </>
        ) : (
          <QueueFailure
            retryHref={buildQueueHref(organization.slug, filters, mode)}
          />
        )}
      </section>
    </div>
  );
}

async function CustomerTickets({
  claims,
  resolved,
  searchParams,
  mode,
}: {
  claims: VerifiedClaims;
  resolved: ResolvedOrganization;
  searchParams: SearchParams;
  mode: WorkspaceMode;
}) {
  const filters = parseRequestSearchParams(searchParams);
  const organization = resolved.organization;
  const t = await getTranslations("Tickets.list");

  if (resolved.requestedSlug !== organization.slug) {
    redirect(buildQueueHref(organization.slug, filters, mode));
  }

  // The header count and the page-past-end redirect need the summary before the
  // rows stream; the list itself is read once, inside the Suspense child.
  const summary = await readSummary(claims, organization.id, filters);

  const lastPage = Math.max(summary?.pageCount ?? 1, 1);
  if (summary && filters.page > lastPage) {
    redirect(
      buildQueueHref(organization.slug, { ...filters, page: lastPage }, mode),
    );
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-8 p-4 pt-8 max-md:pb-0 md:gap-8 md:px-0 md:py-8">
      <Suspense fallback={null}>
        <JoinedNotice
          audience="customer"
          organizationName={organization.name}
        />
      </Suspense>

      <PageHeader
        title={t("title")}
        meta={summary ? t("count", { count: summary.total }) : undefined}
        actions={
          <Link
            href={workspacePath(mode, organization.slug, "/tickets/new")}
            className={buttonVariants({
              className: "max-md:w-full [@media(pointer:coarse)]:h-11",
            })}
          >
            {t("newRequest")}
          </Link>
        }
      />

      <section
        aria-labelledby="requests-heading"
        className="flex min-h-0 flex-1 flex-col overflow-hidden rounded-xl border border-border bg-card max-md:-mx-4 max-md:rounded-none max-md:border-x-0 max-md:border-b-0"
      >
        <h2 id="requests-heading" className="sr-only">
          {t("sectionLabel")}
        </h2>

        <RequestToolbar
          organizationSlug={organization.slug}
          filters={filters}
        />

        {summary ? (
          <>
            <Suspense
              key={`${filters.q}|${filters.status ?? ""}|${filters.page}`}
              fallback={<RequestLoading />}
            >
              <RequestResults
                claims={claims}
                organizationId={organization.id}
                organizationSlug={organization.slug}
                filters={filters}
                summary={summary}
                mode={mode}
              />
            </Suspense>
            <QueuePagination
              noun={t("noun")}
              compact
              total={summary.total}
              page={filters.page}
              pageCount={summary.pageCount}
              pageSize={QUEUE_PAGE_SIZE}
              hrefForPage={(page) =>
                buildQueueHref(organization.slug, { ...filters, page }, mode)
              }
            />
          </>
        ) : (
          <RequestFailure
            retryHref={buildQueueHref(organization.slug, filters, mode)}
          />
        )}
      </section>
    </div>
  );
}

export async function WorkspaceTicketsPage({
  mode,
  params,
  searchParams,
}: TicketsPageProps) {
  const [{ orgSlug }, query] = await Promise.all([params, searchParams]);
  const { claims, organization, role } = await requireWorkspaceOrganizationPage(
    mode,
    orgSlug,
    {
      path: "/tickets",
      searchParams: query,
      loginNext: workspacePath(mode, orgSlug, "/tickets"),
    },
  );
  const resolved: ResolvedOrganization = {
    organization,
    membership: { role, status: "active" },
    requestedSlug: orgSlug,
  };

  if (role === "customer") {
    return (
      <CustomerTickets
        claims={claims}
        resolved={resolved}
        searchParams={query}
        mode={mode}
      />
    );
  }

  if (!isStaffRole(role)) {
    notFound();
  }

  return (
    <StaffTickets
      claims={claims}
      resolved={resolved}
      searchParams={query}
      mode={mode}
    />
  );
}
