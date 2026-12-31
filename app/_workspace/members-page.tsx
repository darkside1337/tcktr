import Link from "next/link";
import { Suspense } from "react";
import { getTranslations } from "next-intl/server";
import { PageHeader } from "@/components/shared/page-header";
import { RoleDenied } from "@/components/shared/role-denied";
import { buttonVariants } from "@/components/ui/button";
import { MemberRow } from "@/features/members/components/member-row";
import { MemberToolbar } from "@/features/members/components/member-toolbar";
import { MemberNotices } from "@/features/members/components/members-panel";
import { MembersEmpty } from "@/features/members/components/members-empty";
import { MembersFailure } from "@/features/members/components/members-failure";
import { MembersOutOfRange } from "@/features/members/components/members-out-of-range";
import { MembersLoading } from "@/features/members/components/members-loading";
import { MembersPanel } from "@/features/members/components/members-panel";
import {
  listMembersForClaims,
  type MemberListPage,
} from "@/features/members/queries";
import {
  MEMBER_PAGE_SIZE,
  buildMemberListHref,
  hasMemberListFilters,
  parseMemberListSearchParams,
  type MemberListFilters,
} from "@/features/members/schemas";
import {
  isAdministratorRole,
  isStaffRole,
  type OrganizationRole,
} from "@/lib/permissions/roles";
import { bidiIsolatorsFor } from "@/lib/i18n/bidi";
import { getAppLocale } from "@/lib/i18n/request-locale";
import { QueuePagination } from "@/features/tickets/components/queue-pagination";
import { requireWorkspaceOrganizationPage } from "@/app/_workspace/guards";
import {
  workspacePath,
  type WorkspaceMode,
} from "@/lib/routing/workspace-mode";

export const dynamic = "force-dynamic";

const ADMIN_GRID = {
  gridTemplateColumns: "var(--admin-grid)",
} as React.CSSProperties;

// DESIGN §Admin tables: the six-column grid is set per table, never assumed.
const ADMIN_GRID_VARIABLE = {
  "--admin-grid": "minmax(0, 1fr) 148px 132px 112px 128px 56px",
} as React.CSSProperties;

type MembersPageProps = {
  mode: WorkspaceMode;
  params: Promise<{ orgSlug: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

type MembersResult =
  { status: "success"; page: MemberListPage } | { status: "error" };

async function MembersCount({
  resultPromise,
}: {
  resultPromise: Promise<MembersResult>;
}) {
  const result = await resultPromise;
  if (result.status !== "success") return null;
  const t = await getTranslations();
  return t("Members.count", { count: result.page.total });
}

async function MembersList({
  resultPromise,
  organizationSlug,
  filters,
  viewerRole,
  mode,
}: {
  resultPromise: Promise<MembersResult>;
  organizationSlug: string;
  filters: MemberListFilters;
  viewerRole: OrganizationRole;
  mode: WorkspaceMode;
}) {
  const result = await resultPromise;
  if (result.status !== "success") {
    return (
      <MembersFailure
        retryHref={buildMemberListHref(organizationSlug, filters, mode)}
      />
    );
  }

  const t = await getTranslations();
  const page = result.page;
  const lastPage = Math.max(page.pageCount, 1);
  const clearFiltersHref = hasMemberListFilters(filters)
    ? buildMemberListHref(
        organizationSlug,
        parseMemberListSearchParams(undefined),
        mode,
      )
    : undefined;

  // An out-of-range page number is not a search miss: the rows exist, just
  // not here, so offer the last valid page instead of "No members match".
  if (page.members.length === 0 && page.total > 0 && page.page > lastPage) {
    return (
      <MembersOutOfRange
        lastPage={lastPage}
        lastPageHref={buildMemberListHref(
          organizationSlug,
          {
            ...filters,
            page: lastPage,
          },
          mode,
        )}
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
            readOnly={mode === "demo"}
          />
        ))}
      </ul>
      {showPagination ? (
        <QueuePagination
          total={page.total}
          page={page.page}
          pageCount={page.pageCount}
          pageSize={MEMBER_PAGE_SIZE}
          noun={t("Members.paginationNoun")}
          emptySummary={t("Members.paginationEmpty")}
          hrefForPage={(target) =>
            buildMemberListHref(
              organizationSlug,
              { ...filters, page: target },
              mode,
            )
          }
        />
      ) : null}
    </>
  );
}

export async function WorkspaceMembersPage({
  mode,
  params,
  searchParams,
}: MembersPageProps) {
  const [{ orgSlug }, rawSearchParams] = await Promise.all([
    params,
    searchParams,
  ]);
  const t = await getTranslations();

  // Re-verify independently of the layout (ADR-0015): the page owns the role
  // check and the canonical redirect.
  const { claims, organization, role } = await requireWorkspaceOrganizationPage(
    mode,
    orgSlug,
    {
      path: "/members",
      searchParams: rawSearchParams,
    },
  );

  if (!isStaffRole(role)) {
    const rtl = (await getAppLocale()) === "ar";
    const { auto } = bidiIsolatorsFor(rtl);
    const organizationName = auto(organization.name);
    return (
      <>
        <h1 className="sr-only">{t("Members.title")}</h1>
        <RoleDenied
          title={t("Common.roleDenied.customerTitle")}
          explanation={t("Common.roleDenied.customerExplanation", {
            organizationName,
          })}
          action={
            <Link
              href={workspacePath(mode, organization.slug, "/tickets")}
              className={buttonVariants()}
            >
              {t("Common.roleDenied.customerAction")}
            </Link>
          }
          note={t("Common.roleDenied.customerNote")}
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
      readOnly={mode === "demo"}
    >
      <div className="flex min-h-0 flex-1 flex-col p-4 md:p-8">
        <PageHeader
          title={t("Members.title")}
          meta={
            <Suspense fallback={null}>
              <MembersCount resultPromise={resultPromise} />
            </Suspense>
          }
          actions={
            canManage && mode !== "demo" ? (
              <Link
                href={workspacePath(mode, organization.slug, "/invitations")}
                className={buttonVariants({
                  className: "[@media(pointer:coarse)]:h-11",
                })}
              >
                {t("Members.invite")}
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
            {t("Members.title")}
          </h2>
          <div
            data-admin-header
            style={ADMIN_GRID}
            className="hidden h-10 items-center gap-4 border-b border-border bg-surface-container px-4 text-[13px] leading-5 font-semibold text-muted-foreground min-[900px]:grid"
          >
            <span>{t("Members.table.member")}</span>
            <span>{t("Members.table.role")}</span>
            <span>{t("Members.table.status")}</span>
            <span>{t("Members.table.added")}</span>
            <span>{t("Members.table.lastActive")}</span>
            <span className="sr-only">{t("Members.table.actions")}</span>
          </div>

          <Suspense fallback={<MembersLoading />}>
            <MembersList
              resultPromise={resultPromise}
              organizationSlug={organization.slug}
              filters={filters}
              viewerRole={role}
              mode={mode}
            />
          </Suspense>
        </section>
      </div>
    </MembersPanel>
  );
}
