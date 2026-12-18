import "server-only";
import { sql, type SQL } from "drizzle-orm";
import {
  withUserTransaction,
  type DbTransaction,
  type VerifiedClaims,
} from "../../lib/db/with-user-transaction";
import type { QueueTicket } from "../tickets/queries";
import type { TicketPriority, TicketStatus } from "../tickets/schemas";
import {
  DASHBOARD_PREVIEW_LIMIT,
  dashboardRevision,
  type DashboardCounts,
} from "./domain";

export type DashboardQueues = {
  assigned: QueueTicket[];
  unassigned: QueueTicket[];
};

export type DashboardSnapshot = {
  counts: DashboardCounts;
  queues: DashboardQueues;
  revision: string;
  updatedAt: string; // ISO page-read time displayed as "Updated HH:MM"
};

export type TicketCountsRevision = {
  revision: string;
  updatedAt: string; // ISO page-read time for initial P-08 prop
};

type DashboardCountsRow = {
  total: string;
  open: string;
  in_progress: string;
  waiting_for_customer: string;
  resolved: string;
  closed: string;
  low: string;
  normal: string;
  high: string;
  urgent: string;
  assigned_to_viewer: string;
  unassigned: string;
  change_token: string;
};

function toCount(value: string): number {
  const count = Number(value);
  if (typeof count !== "number" || !Number.isFinite(count)) {
    throw new Error("Dashboard count was not numeric");
  }
  return count;
}

async function isActiveStaff(
  tx: DbTransaction,
  organizationId: string,
): Promise<boolean> {
  const rows = await tx.execute<{ active: boolean }>(
    sql`select private.is_active_staff(${organizationId}) as active`,
    "objects",
  );

  return rows[0]?.active === true;
}

// One aggregate for the snapshot and the revision probe: the explicit
// organisation predicate repeats what RLS enforces, and the change token folds
// every row's version and the newest update into one comparable string.
async function readDashboardCounts(
  tx: DbTransaction,
  organizationId: string,
): Promise<{ counts: DashboardCounts; changeToken: string }> {
  const rows = await tx.execute<DashboardCountsRow>(
    sql`select count(*)::text as total,
               count(*) filter (where t.status = 'open')::text as open,
               count(*) filter (where t.status = 'in_progress')::text as in_progress,
               count(*) filter (where t.status = 'waiting_for_customer')::text as waiting_for_customer,
               count(*) filter (where t.status = 'resolved')::text as resolved,
               count(*) filter (where t.status = 'closed')::text as closed,
               count(*) filter (where t.priority = 'low')::text as low,
               count(*) filter (where t.priority = 'normal')::text as normal,
               count(*) filter (where t.priority = 'high')::text as high,
               count(*) filter (where t.priority = 'urgent')::text as urgent,
               count(*) filter (where t.assignee_user_id = (select private.current_user_id()))::text as assigned_to_viewer,
               count(*) filter (where t.assignee_user_id is null)::text as unassigned,
               coalesce(sum(t.version), 0)::text || ':' || coalesce(max(t.updated_at)::text, '') as change_token
          from public.tickets t
         where t.organization_id = ${organizationId}`,
    "objects",
  );

  const row = rows[0];
  if (!row) {
    throw new Error("Dashboard counts query returned no row");
  }

  const byStatus: Record<TicketStatus, number> = {
    open: toCount(row.open),
    in_progress: toCount(row.in_progress),
    waiting_for_customer: toCount(row.waiting_for_customer),
    resolved: toCount(row.resolved),
    closed: toCount(row.closed),
  };
  const byPriority: Record<TicketPriority, number> = {
    low: toCount(row.low),
    normal: toCount(row.normal),
    high: toCount(row.high),
    urgent: toCount(row.urgent),
  };

  return {
    counts: {
      total: toCount(row.total),
      byStatus,
      byPriority,
      assignedToViewer: toCount(row.assigned_to_viewer),
      unassigned: toCount(row.unassigned),
    },
    changeToken: row.change_token,
  };
}

type QueueTicketRow = {
  id: string;
  number: number;
  subject: string;
  status: string;
  priority: string;
  assignee_display_name: string | null;
  updated_at: Date | string;
};

function queueScope(organizationId: string, assignedToViewer: boolean): SQL {
  return assignedToViewer
    ? sql`t.organization_id = ${organizationId}
          and t.assignee_user_id = (select private.current_user_id())`
    : sql`t.organization_id = ${organizationId}
          and t.assignee_user_id is null`;
}

// One bounded read per panel: the assignee display name comes from a join, not
// a per-row lookup, and the order matches the staff queue.
async function readQueuePreview(
  tx: DbTransaction,
  organizationId: string,
  assignedToViewer: boolean,
): Promise<QueueTicket[]> {
  const rows = await tx.execute<QueueTicketRow>(
    sql`select t.id, t.number, t.subject, t.status, t.priority, t.updated_at,
               assignee.display_name as assignee_display_name
          from public.tickets t
          left join public.profiles assignee on assignee.id = t.assignee_user_id
         where ${queueScope(organizationId, assignedToViewer)}
         order by t.updated_at desc, t.number desc
         limit ${DASHBOARD_PREVIEW_LIMIT}`,
    "objects",
  );

  return rows.map((row) => ({
    id: row.id,
    number: row.number,
    subject: row.subject,
    status: row.status as TicketStatus,
    priority: row.priority as TicketPriority,
    assigneeDisplayName: row.assignee_display_name,
    updatedAt: new Date(row.updated_at).toISOString(),
  }));
}

export async function getDashboardSnapshotForClaims(
  verifiedClaims: VerifiedClaims | null,
  organizationId: string,
): Promise<DashboardSnapshot | null> {
  if (!verifiedClaims) {
    return null;
  }

  return withUserTransaction(verifiedClaims, async (tx) => {
    if (!(await isActiveStaff(tx, organizationId))) {
      return null;
    }

    const { counts, changeToken } = await readDashboardCounts(
      tx,
      organizationId,
    );
    const assigned = await readQueuePreview(tx, organizationId, true);
    const unassigned = await readQueuePreview(tx, organizationId, false);

    return {
      counts,
      queues: { assigned, unassigned },
      revision: dashboardRevision({ ...counts, changeToken }),
      updatedAt: new Date().toISOString(),
    };
  });
}

export async function getTicketCountsRevisionForClaims(
  verifiedClaims: VerifiedClaims | null,
  organizationId: string,
): Promise<TicketCountsRevision | null> {
  if (!verifiedClaims) {
    return null;
  }

  return withUserTransaction(verifiedClaims, async (tx) => {
    if (!(await isActiveStaff(tx, organizationId))) {
      return null;
    }

    const { counts, changeToken } = await readDashboardCounts(
      tx,
      organizationId,
    );

    return {
      revision: dashboardRevision({ ...counts, changeToken }),
      updatedAt: new Date().toISOString(),
    };
  });
}
