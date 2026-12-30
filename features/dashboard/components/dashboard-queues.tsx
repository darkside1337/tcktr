import Link from "next/link";
import { useTranslations } from "next-intl";
import { QueueRow } from "@/features/tickets/components/queue-row";
import type { QueueTicket } from "@/features/tickets/queries";
import { buildQueueHref } from "@/features/tickets/schemas";
import { DASHBOARD_PREVIEW_LIMIT } from "@/features/dashboard/domain";
import {
  workspacePath,
  type WorkspaceMode,
} from "@/lib/routing/workspace-mode";

type DashboardQueuesProps = {
  organizationSlug: string;
  viewerUserId: string;
  queues: {
    assigned: QueueTicket[];
    unassigned: QueueTicket[];
  };
  mode?: WorkspaceMode;
};

type QueuePanelProps = {
  id: string;
  title: string;
  viewQueueName: string;
  queueHref: string;
  organizationSlug: string;
  rows: QueueTicket[];
  mode: WorkspaceMode;
};

// One preview panel: heading, one View queue link and at most six rows. The
// rows beyond the third are hidden below md by CSS only, so the DOM and the
// desktop reading stay identical.
function QueuePanel({
  id,
  title,
  viewQueueName,
  queueHref,
  organizationSlug,
  rows,
  mode,
}: QueuePanelProps) {
  const t = useTranslations("Dashboard.queues");
  const preview = rows.slice(0, DASHBOARD_PREVIEW_LIMIT);

  return (
    <section
      aria-labelledby={id}
      className="flex min-w-0 flex-col overflow-hidden rounded-xl border border-border bg-card"
    >
      <div className="flex items-center justify-between gap-4 border-b border-border px-4 py-3">
        <h2
          id={id}
          className="text-base leading-6 font-semibold text-foreground"
        >
          {title}
        </h2>
        <Link
          href={queueHref}
          aria-label={viewQueueName}
          className="rounded-md text-[13px] leading-5 font-medium text-foreground underline underline-offset-4 hover:text-muted-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
        >
          {t("viewQueue")}
        </Link>
      </div>
      {preview.length === 0 ? (
        <p className="sr-only">{t("empty")}</p>
      ) : (
        <ul className="m-0 list-none p-0">
          {preview.map((ticket, index) => (
            <li
              key={ticket.id}
              className={index >= 3 ? "max-md:hidden" : undefined}
            >
              <QueueRow
                ticket={ticket}
                href={`${workspacePath(
                  mode,
                  organizationSlug,
                  `/tickets/${ticket.number}`,
                )}?from=${encodeURIComponent(queueHref)}`}
              />
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

export function DashboardQueues({
  organizationSlug,
  viewerUserId,
  queues,
  mode = "real",
}: DashboardQueuesProps) {
  const t = useTranslations("Dashboard.queues");
  const assigneeT = useTranslations("Common.assignee");
  const unassignedTitle = assigneeT("unassigned");

  return (
    <section aria-label={t("sectionLabel")} className="flex flex-col gap-4">
      <div className="grid gap-4">
        <QueuePanel
          id="dashboard-your-work"
          title={t("yourWork")}
          viewQueueName={t("viewAssigned")}
          queueHref={buildQueueHref(
            organizationSlug,
            {
              q: "",
              assignee: viewerUserId,
              page: 1,
            },
            mode,
          )}
          organizationSlug={organizationSlug}
          rows={queues.assigned}
          mode={mode}
        />
        <QueuePanel
          id="dashboard-unassigned"
          title={unassignedTitle}
          viewQueueName={t("viewUnassigned")}
          queueHref={buildQueueHref(
            organizationSlug,
            {
              q: "",
              assignee: "unassigned",
              page: 1,
            },
            mode,
          )}
          organizationSlug={organizationSlug}
          rows={queues.unassigned}
          mode={mode}
        />
      </div>
    </section>
  );
}
