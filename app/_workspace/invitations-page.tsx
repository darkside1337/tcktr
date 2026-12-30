import Link from "next/link";
import { Suspense } from "react";
import { getTranslations } from "next-intl/server";
import { PageHeader } from "@/components/shared/page-header";
import { RoleDenied } from "@/components/shared/role-denied";
import { StateSurface } from "@/components/shared/state-surface";
import { buttonVariants } from "@/components/ui/button";
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyTitle,
} from "@/components/ui/empty";
import { InvitationCreateRegion } from "@/features/invitations/components/invitation-create-region";
import { InvitationRow } from "@/features/invitations/components/invitation-row";
import { InvitationsPanel } from "@/features/invitations/components/invitations-panel";
import { InvitationsLoading } from "@/features/invitations/components/invitations-loading";
import {
  countInvitationsForClaims,
  listInvitationsForClaims,
} from "@/features/invitations/queries";
import type { VerifiedClaims } from "@/lib/db/with-user-transaction";
import { bidiIsolatorsFor } from "@/lib/i18n/bidi";
import { getAppLocale } from "@/lib/i18n/request-locale";
import { isAdministratorRole, isStaffRole } from "@/lib/permissions/roles";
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

type InvitationsPageProps = {
  mode: WorkspaceMode;
  params: Promise<{ orgSlug: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

async function InvitationList({
  claims,
  organizationId,
  organizationSlug,
  mode,
  readOnly,
}: {
  claims: VerifiedClaims;
  organizationId: string;
  organizationSlug: string;
  mode: WorkspaceMode;
  readOnly: boolean;
}) {
  const t = await getTranslations();
  let invitations: Awaited<ReturnType<typeof listInvitationsForClaims>>;
  try {
    invitations = await listInvitationsForClaims(claims, organizationId);
  } catch {
    return (
      <div className="flex min-h-[336px] flex-1 items-center justify-center p-4">
        <StateSurface
          size="inline"
          icon="alert"
          title={t("Invitations.failure.title")}
          explanation={t("Invitations.failure.description")}
          actions={
            <a
              href={workspacePath(mode, organizationSlug, "/invitations")}
              className={buttonVariants()}
            >
              {t("Common.actions.tryAgain")}
            </a>
          }
        />
      </div>
    );
  }

  if (invitations.length === 0) {
    return (
      <Empty className="border-0 bg-transparent px-4 py-[58px]">
        <EmptyHeader className="max-w-md">
          <EmptyTitle className="text-[22px] leading-[30px]">
            {t("Invitations.empty.title")}
          </EmptyTitle>
          <EmptyDescription className="text-[13px] leading-5">
            {t("Invitations.empty.description")}
          </EmptyDescription>
        </EmptyHeader>
        <EmptyContent className="max-w-md">
          {readOnly ? null : (
            <Link
              href="#create-invitation"
              className="inline-flex h-9 items-center justify-center rounded-full border border-transparent bg-secondary px-4 text-[13px] leading-5 font-medium text-secondary-foreground hover:bg-muted focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring [@media(pointer:coarse)]:h-11"
            >
              {t("Invitations.empty.create")}
            </Link>
          )}
        </EmptyContent>
      </Empty>
    );
  }

  return (
    <ul
      aria-labelledby="invitations-heading"
      className="m-0 flex min-h-0 list-none flex-col gap-2 p-0 min-[900px]:block"
    >
      {invitations.map((invitation) => (
        <InvitationRow
          key={invitation.id}
          invitation={invitation}
          readOnly={readOnly}
        />
      ))}
    </ul>
  );
}

export async function WorkspaceInvitationsPage({
  mode,
  params,
  searchParams,
}: InvitationsPageProps) {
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
      path: "/invitations",
      searchParams: rawSearchParams,
    },
  );

  if (!isAdministratorRole(role)) {
    const isAgent = isStaffRole(role);
    const rtl = (await getAppLocale()) === "ar";
    const { auto } = bidiIsolatorsFor(rtl);
    const organizationName = auto(organization.name);
    const copy = isAgent
      ? {
          title: t("Invitations.denied.agentTitle"),
          explanation: t("Invitations.denied.agentExplanation", {
            organizationName,
          }),
          action: t("Invitations.denied.agentAction"),
          note: t("Invitations.denied.agentNote"),
        }
      : {
          title: t("Common.roleDenied.customerTitle"),
          explanation: t("Common.roleDenied.customerExplanation", {
            organizationName,
          }),
          action: t("Common.roleDenied.customerAction"),
          note: t("Common.roleDenied.customerNote"),
        };

    // The customer branch is built here and becomes reachable when the P4
    // layout renders the customer shell; the layout is never the boundary.
    return (
      <>
        <h1 className="sr-only">{t("Invitations.title")}</h1>
        <RoleDenied
          title={copy.title}
          explanation={copy.explanation}
          action={
            <Link
              href={workspacePath(mode, organization.slug, "/tickets")}
              className={buttonVariants()}
            >
              {copy.action}
            </Link>
          }
          note={copy.note}
        />
      </>
    );
  }

  let total: number | null = null;
  try {
    total = await countInvitationsForClaims(claims, organization.id);
  } catch {
    total = null;
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col p-4 md:p-8">
      <PageHeader
        title={t("Invitations.title")}
        meta={
          total === null ? undefined : t("Invitations.count", { count: total })
        }
        className="mb-6 md:mb-8"
      />

      <InvitationsPanel organizationId={organization.id}>
        {mode === "demo" ? null : (
          <InvitationCreateRegion organizationId={organization.id} />
        )}

        <section
          aria-labelledby="invitations-heading"
          data-invitations-list
          style={ADMIN_GRID_VARIABLE}
          className="mt-6 flex min-h-0 flex-col min-[900px]:overflow-hidden min-[900px]:rounded-xl min-[900px]:border min-[900px]:border-border min-[900px]:bg-card"
        >
          <h2 id="invitations-heading" className="sr-only">
            {t("Invitations.title")}
          </h2>
          <div
            data-admin-header
            style={ADMIN_GRID}
            className="hidden h-10 items-center gap-4 border-b border-border bg-surface-container px-4 text-[13px] leading-5 font-semibold text-muted-foreground min-[900px]:grid"
          >
            <span>{t("Invitations.table.recipient")}</span>
            <span>{t("Invitations.table.role")}</span>
            <span>{t("Invitations.table.status")}</span>
            <span>{t("Invitations.table.sent")}</span>
            <span>{t("Invitations.table.expires")}</span>
            <span className="sr-only">{t("Invitations.table.actions")}</span>
          </div>

          <Suspense fallback={<InvitationsLoading />}>
            <InvitationList
              claims={claims}
              organizationId={organization.id}
              organizationSlug={organization.slug}
              mode={mode}
              readOnly={mode === "demo"}
            />
          </Suspense>
        </section>
      </InvitationsPanel>
    </div>
  );
}
