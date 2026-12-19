import Link from "next/link";
import { Suspense } from "react";
import { PageHeader } from "../../../../components/shared/page-header";
import { RoleDenied } from "../../../../components/shared/role-denied";
import { buttonVariants } from "../../../../components/ui/button";
import { MemberRow } from "../../../../features/members/components/member-row";
import { MemberToolbar } from "../../../../features/members/components/member-toolbar";
import { MemberNotices } from "../../../../features/members/components/members-panel";
import { MembersEmpty } from "../../../../features/members/components/members-empty";
import { MembersFailure } from "../../../../features/members/components/members-failure";
import { MembersOutOfRange } from "../../../../features/members/components/members-out-of-range";
import { MembersLoading } from "../../../../features/members/components/members-loading";
import { MembersPanel } from "../../../../features/members/components/members-panel";
import {
  listMembersForClaims,
  type MemberListPage,
} from "../../../../features/members/queries";
import {
  MEMBER_PAGE_SIZE,
  buildMemberListHref,
  hasMemberListFilters,
  parseMemberListSearchParams,
  type MemberListFilters,
} from "../../../../features/members/schemas";
import {
  isAdministratorRole,
  isStaffRole,
  type OrganizationRole,
} from "../../../../lib/permissions/roles";
import { QueuePagination } from "../../../../features/tickets/components/queue-pagination";
import { requireOrganizationPage } from "../require-organization-page";

export const dynamic = "force-dynamic";

const ADMIN_GRID = {
  gridTemplateColumns: "var(--admin-grid)",
} as React.CSSProperties;

// DESIGN §Admin tables: the six-column grid is set per table, never assumed.
const ADMIN_GRID_VARIABLE = {
  "--admin-grid": "minmax(0, 1fr) 148px 132px 112px 128px 56px",
} as React.CSSProperties;

type MembersPageProps = {
  params: Promise<{ orgSlug: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

type MembersResult =
  { status: "success"; page: MemberListPage } | { status: "error" };

function memberCountLabel(total: number): string {
  return total === 1 ? "1 member" : `${total} members`;
}

async function MembersCount({
  resultPromise,
}: {
  resultPromise: Promise<MembersResult>;
}) {
  const result = await resultPromise;
  if (result.status !== "success") return null;
  return memberCountLabel(result.page.total);
}

async function MembersList({
  resultPromise,
  organizationSlug,
  filters,
  viewerRole,
}: {
  resultPromise: Promise<MembersResult>;
  organizationSlug: string;
  filters: MemberListFilters;
  viewerRole: OrganizationRole;
}) {
  const result = await resultPromise;
  if (result.status !== "success") {
    return (
      <MembersFailure
        retryHref={buildMemberListHref(organizationSlug, filters)}
      />
    );
  }

  const page = result.page;
  const lastPage = Math.max(page.pageCount, 1);
  const clearFiltersHref = hasMemberListFilters(filters)
    ? buildMemberListHref(
        organizationSlug,
        parseMemberListSearchParams(undefined),
      )
    : undefined;

  // An out-of-range page number is not a search miss: the rows exist, just
  // not here, so offer the last valid page instead of "No members match".
  if (page.members.length === 0 && page.total > 0 && page.page > lastPage) {
    return (
      <MembersOutOfRange
        lastPage={lastPage}
        lastPageHref={buildMemberListHref(organizationSlug, {
          ...filters,
          page: lastPage,
        })}
        clearFiltersHref={clearFiltersHref}
      />
    );
  }

  if (page.members.length === 0) {
    return <MembersEmpty clearFiltersHref={clearFiltersHref} />;
  }

  const showPagination = page.total > 0 && page.pageCount > 1;

  return (
    <>
      <ul
        aria-labelledby="members-heading"
        className="m-0 flex min-h-0 list-none flex-col gap-2 p-0 min-[900px]:block"
      >
        {page.members.map((member) => (
          <MemberRow
            key={member.membershipId}
            member={member}
            viewerRole={viewerRole}
          />
        ))}
      </ul>
      {showPagination ? (
        <QueuePagination
          total={page.total}
          page={page.page}
          pageCount={page.pageCount}
          pageSize={MEMBER_PAGE_SIZE}
          noun="members"
          hrefForPage={(target) =>
            buildMemberListHref(organizationSlug, { ...filters, page: target })
          }
        />
      ) : null}
    </>
  );
}

export default async function MembersPage({
  params,
  searchParams,
}: MembersPageProps) {
  const [{ orgSlug }, rawSearchParams] = await Promise.all([
    params,
    searchParams,
  ]);

  // Re-verify independently of the layout (ADR-0015): the page owns the role
  // check and the canonical redirect.
  const { claims, organization, role } = await requireOrganizationPage(
    orgSlug,
    {
      path: "/members",
      searchParams: rawSearchParams,
    },
  );

  if (!isStaffRole(role)) {
    return (
      <>
        <h1 className="sr-only">Members</h1>
        <RoleDenied
          title="Only staff can use this screen"
          explanation={`You are a customer in ${organization.name}. This screen belongs to owners, admins and agents. Your requests are still available.`}
          action={
            <Link
              href={`/o/${organization.slug}/tickets`}
              className={buttonVariants()}
            >
              Back to your requests
            </Link>
          }
          note="Ask an owner or admin if you need something changed."
        />
      </>
    );
  }

  const filters = parseMemberListSearchParams(rawSearchParams);
  const canManage = isAdministratorRole(role);
  const resultPromise: Promise<MembersResult> = listMembersForClaims(
    claims,
    organization.id,
    filters,
  )
    .then((page) =>
      page
        ? ({ status: "success", page } as const)
        : { status: "error" as const },
    )
    .catch(() => ({ status: "error" as const }));

  return (
    <MembersPanel
      organizationId={organization.id}
      organizationSlug={organization.slug}
      filters={filters}
    >
      <div className="flex min-h-0 flex-1 flex-col p-4 md:p-8">
        <PageHeader
          title="Members"
          meta={
            <Suspense fallback={null}>
              <MembersCount resultPromise={resultPromise} />
            </Suspense>
          }
          actions={
            canManage ? (
              <Link
                href={`/o/${organization.slug}/invitations`}
                className={buttonVariants({
                  className: "[@media(pointer:coarse)]:h-11",
                })}
              >
                Invite member
              </Link>
            ) : undefined
          }
          compactAction
          className="mb-6"
        />

        <MemberNotices />
        <MemberToolbar organizationSlug={organization.slug} filters={filters} />

        <section
          aria-labelledby="members-heading"
          data-members-list
          style={ADMIN_GRID_VARIABLE}
          className="flex min-h-0 flex-col min-[900px]:overflow-hidden min-[900px]:rounded-xl min-[900px]:border min-[900px]:border-border min-[900px]:bg-card"
        >
          <h2 id="members-heading" className="sr-only">
            Members
          </h2>
          <div
            data-admin-header
            style={ADMIN_GRID}
            className="hidden h-10 items-center gap-4 border-b border-border bg-surface-container px-4 text-[13px] leading-5 font-semibold text-muted-foreground min-[900px]:grid"
          >
            <span>Member</span>
            <span>Role</span>
            <span>Status</span>
            <span>Added</span>
            <span>Last active</span>
            <span className="sr-only">Actions</span>
          </div>

          <Suspense fallback={<MembersLoading />}>
            <MembersList
              resultPromise={resultPromise}
              organizationSlug={organization.slug}
              filters={filters}
              viewerRole={role}
            />
          </Suspense>
        </section>
      </div>
    </MembersPanel>
  );
}
