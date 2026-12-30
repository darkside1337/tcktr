import { Inbox } from "lucide-react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { buttonVariants } from "@/components/ui/button";
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/components/ui/empty";
import {
  buildQueueHref,
  TICKET_STATUSES,
  type TicketPriority,
} from "@/features/tickets/schemas";
import type { DashboardCounts as DashboardCountsData } from "@/features/dashboard/domain";
import { StatCard } from "./stat-card";
import {
  workspacePath,
  type WorkspaceMode,
} from "@/lib/routing/workspace-mode";

// The frame's explicit order. QUEUE_PRIORITY is a keyed record and must never
// supply the reading order by map iteration.
export const DASHBOARD_PRIORITY_ORDER: readonly TicketPriority[] = [
  "urgent",
  "high",
  "normal",
  "low",
];

type DashboardCountsProps = {
  organizationSlug: string;
  viewerUserId: string;
  counts: DashboardCountsData;
  mode?: WorkspaceMode;
};

function CountGroup({
  heading,
  children,
}: {
  heading: string;
  children: React.ReactNode;
}) {
  return (
    <div className="flex flex-col gap-3">
      <h2 className="text-base leading-6 font-semibold text-foreground">
        {heading}
      </h2>
      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 md:grid-cols-3 xl:grid-cols-5">
        {children}
      </div>
    </div>
  );
}

export function DashboardCounts({
  organizationSlug,
  viewerUserId,
  counts,
  mode = "real",
}: DashboardCountsProps) {
  const t = useTranslations("Dashboard.counts");
  const statusT = useTranslations("Tickets.queueStatus");
  const priorityT = useTranslations("Tickets.queuePriority");
  const assigneeT = useTranslations("Common.assignee");
  const unassignedLabel = assigneeT("unassigned");

  return (
    <section
      aria-label={t("sectionLabel")}
      className="flex flex-col gap-6 rounded-xl border border-border bg-card p-4 md:p-6"
    >
      <CountGroup heading={t("byStatus")}>
        {TICKET_STATUSES.map((status) => (
          <StatCard
            key={status}
            href={buildQueueHref(
              organizationSlug,
              {
                q: "",
                status,
                page: 1,
              },
              mode,
            )}
            count={counts.byStatus[status]}
            label={statusT(status)}
            total={counts.total}
          />
        ))}
      </CountGroup>

      <CountGroup heading={t("byPriority")}>
        {DASHBOARD_PRIORITY_ORDER.map((priority) => (
          <StatCard
            key={priority}
            href={buildQueueHref(
              organizationSlug,
              {
                q: "",
                priority,
                page: 1,
              },
              mode,
            )}
            count={counts.byPriority[priority]}
            label={priorityT(priority)}
            total={counts.total}
          />
        ))}
      </CountGroup>

      <CountGroup heading={t("byAssignee")}>
        <StatCard
          href={buildQueueHref(
            organizationSlug,
            {
              q: "",
              assignee: viewerUserId,
              page: 1,
            },
            mode,
          )}
          count={counts.assignedToViewer}
          label={t("assignedToYou")}
          total={counts.total}
        />
        <StatCard
          href={buildQueueHref(
            organizationSlug,
            {
              q: "",
              assignee: "unassigned",
              page: 1,
            },
            mode,
          )}
          count={counts.unassigned}
          label={unassignedLabel}
          total={counts.total}
        />
      </CountGroup>
    </section>
  );
}

type DashboardZeroTicketsProps = {
  organizationSlug: string;
  canInvite: boolean;
  mode?: WorkspaceMode;
};

// Zero tickets is one panel instead of both regions. The capability decision
// belongs to the page; this component only places the action or its reason.
export function DashboardZeroTickets({
  organizationSlug,
  canInvite,
  mode = "real",
}: DashboardZeroTicketsProps) {
  const t = useTranslations("Dashboard.zero");

  return (
    <section
      aria-label={t("sectionLabel")}
      className="rounded-xl border border-border bg-card p-4 md:p-6"
    >
      <Empty className="border-0 bg-transparent">
        <EmptyHeader>
          <EmptyMedia variant="icon">
            <Inbox aria-hidden="true" className="size-5" />
          </EmptyMedia>
          <EmptyTitle>{t("title")}</EmptyTitle>
          <EmptyDescription>{t("description")}</EmptyDescription>
        </EmptyHeader>
        <EmptyContent>
          {canInvite ? (
            <Link
              href={workspacePath(mode, organizationSlug, "/invitations")}
              className={buttonVariants({
                className: "max-md:w-full [@media(pointer:coarse)]:h-11",
              })}
            >
              {t("invite")}
            </Link>
          ) : (
            <div className="flex w-full flex-col items-center gap-2">
              <button
                type="button"
                aria-disabled="true"
                aria-describedby="dashboard-invite-reason"
                className="inline-flex h-9 cursor-not-allowed items-center justify-center rounded-full border border-border bg-muted px-4 text-[13px] leading-5 font-medium text-disabled [@media(pointer:coarse)]:h-11 max-md:w-full"
              >
                {t("invite")}
              </button>
              <p
                id="dashboard-invite-reason"
                className="text-center text-[13px] leading-5 text-muted-foreground"
              >
                {t("inviteReason")}
              </p>
            </div>
          )}
        </EmptyContent>
      </Empty>
    </section>
  );
}
