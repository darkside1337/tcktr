import { notFound, redirect } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { Suspense, type ReactNode } from "react";
import { PageHeader } from "@/components/shared/page-header";
import {
  RecoveryPanel,
  Step4Guide,
} from "@/features/demo/components/guide-panels";
import { applyQueryTourFree } from "@/features/demo/components/guide-state";
import { TourFocus } from "@/features/demo/components/tour-focus";
import { getDemoTourContext } from "@/features/demo/server/tour-snapshot";
import { isAdministratorRole, isStaffRole } from "@/lib/permissions/roles";
import type { VerifiedClaims } from "@/lib/db/with-user-transaction";
import { CountsFreshness } from "@/features/dashboard/components/counts-freshness";
import {
  DashboardCounts,
  DashboardZeroTickets,
} from "@/features/dashboard/components/dashboard-counts";
import { DashboardFailure } from "@/features/dashboard/components/dashboard-failure";
import { DashboardLoading } from "@/features/dashboard/components/dashboard-loading";
import { DashboardQueues } from "@/features/dashboard/components/dashboard-queues";
import {
  getDashboardSnapshotForClaims,
  type DashboardSnapshot,
} from "@/features/dashboard/queries";
import { requireOrganizationPage } from "./require-organization-page";

export const dynamic = "force-dynamic";

type DashboardPageProps = {
  params: Promise<{ orgSlug: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

type SnapshotLoad =
  | { status: "ok"; snapshot: DashboardSnapshot }
  | { status: "missing" }
  | { status: "error" };

async function loadDashboardSnapshot(
  claims: VerifiedClaims,
  organizationId: string,
): Promise<SnapshotLoad> {
  try {
    const snapshot = await getDashboardSnapshotForClaims(
      claims,
      organizationId,
    );
    return snapshot ? { status: "ok", snapshot } : { status: "missing" };
  } catch {
    // A failed read is the failure surface; it never replaces the header.
    return { status: "error" };
  }
}

// One shared promise: the header reads the total from it and the content
// reads the rest, so the page is queried once.
async function DashboardHeader({ load }: { load: Promise<SnapshotLoad> }) {
  const result = await load;
  const t = await getTranslations("Dashboard");

  return (
    <PageHeader
      title={t("title")}
      meta={
        result.status === "ok"
          ? t("count", { count: result.snapshot.counts.total })
          : undefined
      }
    />
  );
}

async function DashboardContent({
  load,
  organizationSlug,
  viewerUserId,
  canInvite,
}: {
  load: Promise<SnapshotLoad>;
  organizationSlug: string;
  viewerUserId: string;
  canInvite: boolean;
}) {
  const result = await load;

  if (result.status === "missing") {
    // The guard already resolved an active membership; this is the race where
    // it ended between the two reads, and it stays P-21.
    notFound();
  }

  if (result.status === "error") {
    return <DashboardFailure organizationSlug={organizationSlug} />;
  }

  const { snapshot } = result;

  return (
    <CountsFreshness
      organizationSlug={organizationSlug}
      revision={snapshot.revision}
      updatedAt={snapshot.updatedAt}
    >
      {snapshot.counts.total === 0 ? (
        <DashboardZeroTickets
          organizationSlug={organizationSlug}
          canInvite={canInvite}
        />
      ) : (
        <>
          <DashboardCounts
            organizationSlug={organizationSlug}
            viewerUserId={viewerUserId}
            counts={snapshot.counts}
          />
          <DashboardQueues
            organizationSlug={organizationSlug}
            viewerUserId={viewerUserId}
            queues={snapshot.queues}
          />
        </>
      )}
    </CountsFreshness>
  );
}

const UNREADABLE_EVIDENCE = {
  history: "unreadable",
  conversation: "unreadable",
  note: "unreadable",
} as const;

export default async function DashboardPage({
  params,
  searchParams,
}: DashboardPageProps) {
  const { orgSlug } = await params;

  const { claims, organization, role } = await requireOrganizationPage(
    orgSlug,
    { path: "", loginNext: `/o/${orgSlug}/tickets` },
  );

  // A customer reaching the staff landing is sent to their own list, never
  // refused; a non-member never gets this far (P-21 in the guard).
  if (role === "customer") {
    redirect(`/o/${organization.slug}/tickets`);
  }
  if (!isStaffRole(role)) {
    notFound();
  }

  const [query, tour] = await Promise.all([
    searchParams,
    getDemoTourContext(orgSlug),
  ]);
  const snapshot =
    tour.snapshot && query.tour === "free"
      ? applyQueryTourFree(tour.snapshot)
      : tour.snapshot;

  const load = loadDashboardSnapshot(claims, organization.id);
  let guidePanel: ReactNode = null;
  if (
    snapshot &&
    snapshot.state === "GUIDE" &&
    snapshot.step === "step4" &&
    snapshot.persona === "owner"
  ) {
    guidePanel = (
      <Step4Guide
        assignmentSlug={organization.slug}
        anchorId={snapshot.anchorId}
        evidence={snapshot.evidence ?? UNREADABLE_EVIDENCE}
        missingEvidence={snapshot.missingEvidence}
      />
    );
  }
  let recoveryPanel: ReactNode = null;
  if (
    snapshot &&
    snapshot.state === "OFF_SCRIPT" &&
    snapshot.persona === "owner" &&
    (snapshot.offScript === "ticket_closed" ||
      snapshot.offScript === "composer_unavailable" ||
      snapshot.offScript === "ticket_missing")
  ) {
    recoveryPanel = <RecoveryPanel reason={snapshot.offScript} />;
  }
  const showFocus = query.tour === "continue" && guidePanel !== null;
  const hasTourPanel = guidePanel !== null || recoveryPanel !== null;
  const t = await getTranslations("Dashboard");

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-8 p-4 max-md:pb-0 md:p-8">
      <div className={hasTourPanel ? "flex-none" : "contents"}>
        <Suspense fallback={<PageHeader title={t("title")} />}>
          <DashboardHeader load={load} />
        </Suspense>
      </div>
      {guidePanel ? (
        <div className="shrink-0">
          {showFocus ? <TourFocus targetId="tk-tour-title" /> : null}
          {guidePanel}
        </div>
      ) : null}
      {recoveryPanel ? <div className="shrink-0">{recoveryPanel}</div> : null}
      <div
        className={hasTourPanel ? "flex min-h-0 flex-1 flex-col" : "contents"}
      >
        <Suspense fallback={<DashboardLoading />}>
          <DashboardContent
            load={load}
            organizationSlug={organization.slug}
            viewerUserId={claims.sub}
            canInvite={isAdministratorRole(role)}
          />
        </Suspense>
      </div>
    </div>
  );
}
