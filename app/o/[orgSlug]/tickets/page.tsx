import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { Suspense } from "react";
import { PageHeader } from "../../../../components/shared/page-header";
import { StateSurface } from "../../../../components/shared/state-surface";
import { getVerifiedClaims } from "../../../../lib/auth/server";
import type { VerifiedClaims } from "../../../../lib/db/with-user-transaction";
import { isStaffRole } from "../../../../lib/permissions/roles";
import { resolveOrganizationForClaims } from "../../../../lib/tenant/resolve-organization";
import { QueueEmpty } from "../../../../features/tickets/components/queue-empty";
import { QueueLoading } from "../../../../features/tickets/components/queue-loading";
import { QueuePagination } from "../../../../features/tickets/components/queue-pagination";
import { QueueRow } from "../../../../features/tickets/components/queue-row";
import { QueueToolbar } from "../../../../features/tickets/components/queue-toolbar";
import {
  countTickets,
  listTickets,
  type TicketSummary,
} from "../../../../features/tickets/queries";
import {
  buildQueueHref,
  hasActiveFilters,
  parseQueueSearchParams,
  QUEUE_PAGE_SIZE,
  type QueueFilters,
} from "../../../../features/tickets/schemas";

export const dynamic = "force-dynamic";

type QueuePageProps = {
  params: Promise<{ orgSlug: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

function retryAction(href: string) {
  return (
    <Link
      href={href}
      className="inline-flex h-9 items-center justify-center rounded-full border border-input px-4 text-[13px] leading-5 font-medium text-foreground hover:bg-muted focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring [@media(pointer:coarse)]:h-11"
    >
      Try again
    </Link>
  );
}

function QueueFailure({ retryHref }: { retryHref: string }) {
  return (
    <div className="flex min-h-[336px] flex-1 items-center justify-center">
      <StateSurface
        size="inline"
        icon="alert"
        title="The queue could not be loaded"
        explanation="Your search and filters are still applied. Nothing has changed."
        actions={retryAction(retryHref)}
        note="If this keeps happening, tell an administrator."
      />
    </div>
  );
}

function ticketCountLabel(summary: TicketSummary | null): string {
  if (!summary) return "Tickets unavailable";
  if (summary.total === 1) return "1 ticket";
  return `${summary.total} tickets`;
}

async function QueueResults({
  claims,
  organizationId,
  organizationSlug,
  filters,
}: {
  claims: VerifiedClaims;
  organizationId: string;
  organizationSlug: string;
  filters: QueueFilters;
}) {
  const retryHref = buildQueueHref(organizationSlug, filters);

  let result;
  try {
    result = await listTickets(claims, organizationId, filters);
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
        )}
      />
    );
  }

  return (
    <div className="min-h-0 flex-1" aria-busy="false">
      <h3 id="queue-list-heading" className="sr-only">
        Tickets
      </h3>
      <ul aria-labelledby="queue-list-heading" className="m-0 list-none p-0">
        {result.rows.map((ticket) => (
          <li key={ticket.id}>
            <QueueRow
              ticket={ticket}
              href={`/o/${organizationSlug}/tickets/${ticket.number}`}
            />
          </li>
        ))}
      </ul>
    </div>
  );
}

export default async function TicketsPage({
  params,
  searchParams,
}: QueuePageProps) {
  const { orgSlug } = await params;
  const filters = parseQueueSearchParams(await searchParams);

  const claims = await getVerifiedClaims();
  if (!claims) {
    const next = encodeURIComponent(buildQueueHref(orgSlug, filters));
    redirect(`/login?next=${next}`);
  }

  // Re-verify independently of the layout (ADR-0015): this is the real
  // membership and capability check, not the presentation cache.
  const resolved = await resolveOrganizationForClaims(claims, orgSlug);
  if (!resolved || !isStaffRole(resolved.membership.role)) {
    notFound();
  }

  const organization = resolved.organization;
  if (resolved.requestedSlug !== organization.slug) {
    // The canonical address keeps the whole filter state, not just the slug.
    redirect(buildQueueHref(organization.slug, filters));
  }

  let summary: TicketSummary | null = null;
  try {
    summary = await countTickets(claims, organization.id, filters);
  } catch {
    summary = null;
  }

  const lastPage = Math.max(summary?.pageCount ?? 1, 1);
  if (summary && filters.page > lastPage) {
    redirect(buildQueueHref(organization.slug, { ...filters, page: lastPage }));
  }

  const countLabel = ticketCountLabel(summary);

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-8 p-4 md:p-8">
      <PageHeader title="Queue" meta={countLabel} />

      <section
        aria-labelledby="queue-heading"
        className="flex min-h-0 flex-1 flex-col overflow-hidden rounded-xl border border-border bg-card"
      >
        <h2 id="queue-heading" className="sr-only">
          Ticket queue
        </h2>

        <QueueToolbar q={filters.q} />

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
              />
            </Suspense>
            <QueuePagination
              total={summary.total}
              page={filters.page}
              pageCount={summary.pageCount}
              pageSize={QUEUE_PAGE_SIZE}
              hrefForPage={(page) =>
                buildQueueHref(organization.slug, { ...filters, page })
              }
              disabledReason="Pagination arrives with the queue search in a later release."
            />
          </>
        ) : (
          <QueueFailure
            retryHref={buildQueueHref(organization.slug, filters)}
          />
        )}
      </section>
    </div>
  );
}
