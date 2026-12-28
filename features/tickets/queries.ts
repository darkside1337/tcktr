import "server-only";
import { sql, type SQL } from "drizzle-orm";
import {
  withUserTransaction,
  type DbTransaction,
  type VerifiedClaims,
} from "@/lib/db/with-user-transaction";
import {
  parseTicketNumberSearch,
  QUEUE_PAGE_SIZE,
  type AssigneeOption,
  type QueueFilters,
  type TicketPriority,
  type TicketStatus,
} from "./schemas";
import { DELETED_DISPLAY_NAME } from "@/features/account/domain";
import { dashboardRevision } from "@/features/dashboard/domain";
import { assigneeOption } from "./domain/assignee";

export type QueueTicket = {
  id: string;
  number: number;
  subject: string;
  status: TicketStatus;
  priority: TicketPriority;
  assigneeDisplayName: string | null;
  updatedAt: string;
};

export type TicketListPage = {
  rows: QueueTicket[];
  total: number;
  page: number;
  pageCount: number;
};

export type TicketSummary = {
  total: number;
  page: number;
  pageCount: number;
};

type TicketRow = {
  id: string;
  number: number;
  subject: string;
  status: string;
  priority: string;
  assignee_display_name: string | null;
  updated_at: Date | string;
};

const EMPTY_SUMMARY: TicketSummary = { total: 0, page: 1, pageCount: 0 };

// The organisation predicate is explicit as well as enforced by the policy,
// and every value is a bound parameter. RLS-bound through the caller's claims.
function ticketWhere(organizationId: string, filters: QueueFilters): SQL {
  const conditions: SQL[] = [sql`t.organization_id = ${organizationId}`];

  if (filters.status) {
    conditions.push(sql`t.status = ${filters.status}`);
  }
  if (filters.priority) {
    conditions.push(sql`t.priority = ${filters.priority}`);
  }
  if (filters.assignee === "unassigned") {
    conditions.push(sql`t.assignee_user_id is null`);
  } else if (filters.assignee) {
    conditions.push(sql`t.assignee_user_id = ${filters.assignee}::uuid`);
  }
  if (filters.q) {
    const escaped = filters.q.replace(/[\\%_]/g, "\\$&");
    const like = `%${escaped}%`;
    // A number outside int4 can never match a row and would make Postgres
    // reject the comparison, so it stays a subject term like any other text.
    const ticketNumber = parseTicketNumberSearch(filters.q);
    conditions.push(
      ticketNumber === null
        ? sql`t.subject ilike ${like} escape E'\\\\'`
        : sql`(t.subject ilike ${like} escape E'\\\\' or t.number = ${ticketNumber})`,
    );
  }

  return sql.join(conditions, sql` and `);
}

async function countFor(
  tx: DbTransaction,
  where: SQL,
): Promise<{ total: number; pageCount: number }> {
  const counted = await tx.execute<{ total: string }>(
    sql`select count(*)::text as total from public.tickets t where ${where}`,
    "objects",
  );
  const total = Number(counted[0]?.total ?? 0);

  return { total, pageCount: Math.ceil(total / QUEUE_PAGE_SIZE) };
}

// The header count and pager need the summary before the list streams, so the
// page reads it separately from the rows. Same predicates, same RLS.
export async function countTickets(
  verifiedClaims: VerifiedClaims | null,
  organizationId: string,
  filters: QueueFilters,
): Promise<TicketSummary> {
  if (!verifiedClaims) {
    return EMPTY_SUMMARY;
  }

  return withUserTransaction(verifiedClaims, async (tx) => {
    const count = await countFor(tx, ticketWhere(organizationId, filters));

    return { ...count, page: filters.page };
  });
}

export type StaffQueueFreshness = {
  revision: string;
  updatedAt: string;
};

export type StaffQueueSummary = {
  summary: TicketSummary;
  revision: StaffQueueFreshness | null;
};

// The freshness counter is read before the filtered count in the same
// transaction so a mutation committed between the two cannot pair stale counts
// with a newer revision the probe accepts as current.
export async function getStaffQueueSummaryForClaims(
  verifiedClaims: VerifiedClaims | null,
  organizationId: string,
  filters: QueueFilters,
): Promise<StaffQueueSummary> {
  if (!verifiedClaims) {
    return { summary: EMPTY_SUMMARY, revision: null };
  }

  return withUserTransaction(verifiedClaims, async (tx) => {
    const revisionRows = await tx.execute<{ revision: string | null }>(
      sql`select private.ticket_revision(${organizationId}) as revision`,
      "objects",
    );
    const rawRevision = revisionRows[0]?.revision;
    const updatedAt = new Date().toISOString();

    const count = await countFor(tx, ticketWhere(organizationId, filters));

    return {
      summary: { ...count, page: filters.page },
      revision:
        rawRevision === null || rawRevision === undefined
          ? null
          : {
              revision: dashboardRevision({ revision: String(rawRevision) }),
              updatedAt,
            },
    };
  });
}

// RLS-bound read for the list region. The caller has already re-verified an
// active staff or customer membership; this query never authorizes from the
// layout, and RLS limits a customer to their own rows. A known summary reuses
// the header count instead of recounting the same filtered set.
export async function listTickets(
  verifiedClaims: VerifiedClaims | null,
  organizationId: string,
  filters: QueueFilters,
  knownSummary?: TicketSummary,
): Promise<TicketListPage> {
  if (!verifiedClaims) {
    return { rows: [], ...EMPTY_SUMMARY };
  }

  return withUserTransaction(verifiedClaims, async (tx) => {
    const where = ticketWhere(organizationId, filters);

    const { total, pageCount } = knownSummary ?? (await countFor(tx, where));
    const offset = (filters.page - 1) * QUEUE_PAGE_SIZE;

    const rows = await tx.execute<TicketRow>(
      sql`select t.id, t.number, t.subject, t.status, t.priority, t.updated_at,
                 assignee.display_name as assignee_display_name
            from public.tickets t
            left join public.profiles assignee on assignee.id = t.assignee_user_id
           where ${where}
           order by t.updated_at desc, t.number desc
           limit ${QUEUE_PAGE_SIZE} offset ${offset}`,
      "objects",
    );

    return {
      rows: rows.map((row) => ({
        id: row.id,
        number: row.number,
        subject: row.subject,
        status: row.status as TicketStatus,
        priority: row.priority as TicketPriority,
        assigneeDisplayName: row.assignee_display_name,
        updatedAt: new Date(row.updated_at).toISOString(),
      })),
      total,
      page: filters.page,
      pageCount,
    };
  });
}

export type TicketDetail = {
  id: string;
  number: number;
  subject: string;
  status: TicketStatus;
  version: number;
  createdAt: string;
  updatedAt: string;
};

type TicketDetailRow = {
  id: string;
  number: number;
  subject: string;
  status: string;
  version: number;
  created_at: Date | string;
  updated_at: Date | string;
};

// P-11 is customer-only in S-03. The predicate repeats what RLS enforces:
// the ticket belongs to the current active customer in the explicit
// organisation. Another customer, organisation or unknown number is null,
// never a staff read and never another tenant's row.
export async function getTicketDetail(
  verifiedClaims: VerifiedClaims | null,
  organizationId: string,
  ticketNumber: number,
): Promise<TicketDetail | null> {
  if (!verifiedClaims) {
    return null;
  }

  return withUserTransaction(verifiedClaims, async (tx) => {
    const rows = await tx.execute<TicketDetailRow>(
      sql`select t.id, t.number, t.subject, t.status, t.version, t.created_at, t.updated_at
            from public.tickets t
           where t.organization_id = ${organizationId}
             and t.number = ${ticketNumber}
             and t.customer_user_id = (select private.current_user_id())
             and (select private.is_active_customer(t.organization_id))
           limit 1`,
      "objects",
    );
    const row = rows[0];
    if (!row) {
      return null;
    }

    return {
      id: row.id,
      number: row.number,
      subject: row.subject,
      status: row.status as TicketStatus,
      version: row.version,
      createdAt: new Date(row.created_at).toISOString(),
      updatedAt: new Date(row.updated_at).toISOString(),
    };
  });
}

export type { AssigneeOption };

type AssigneeOptionRow = {
  user_id: string;
  display_name: string;
  is_deleted: boolean;
};

// The organisation predicate is explicit as well as enforced by the policy:
// `is_active_staff` gates the caller through the claims, so a customer or
// non-member gets an empty list, never an error.
export async function listAssignableStaff(
  verifiedClaims: VerifiedClaims | null,
  organizationId: string,
): Promise<AssigneeOption[]> {
  if (!verifiedClaims) {
    return [];
  }

  return withUserTransaction(verifiedClaims, async (tx) => {
    const rows = await tx.execute<AssigneeOptionRow>(
      sql`select m.user_id, p.display_name, p.is_deleted
            from public.memberships m
            join public.profiles p on p.id = m.user_id
           where m.organization_id = ${organizationId}
             and (select private.is_active_staff(m.organization_id))
             and m.status = 'active'
             and m.role in ('owner', 'admin', 'agent')
           order by p.display_name asc, m.user_id asc`,
      "objects",
    );

    return rows.map((row) => ({
      userId: row.user_id,
      displayName: row.display_name,
      ...(row.is_deleted ? { isDeleted: true } : {}),
    }));
  });
}

export type StaffTicketDetail = {
  id: string;
  number: number;
  subject: string;
  status: TicketStatus;
  priority: TicketPriority;
  version: number;
  createdAt: string;
  updatedAt: string;
  // requestCount is always populated by getStaffTicketDetail; the field is
  // optional only so static fixtures in downstream suites keep compiling
  // until they are updated to the new shape.
  requester: {
    displayName: string;
    isDeleted: boolean;
    requestCount?: number;
  };
  assignee: AssigneeOption | null;
};

type StaffTicketDetailRow = {
  id: string;
  number: number;
  subject: string;
  status: string;
  priority: string;
  version: number;
  created_at: Date | string;
  updated_at: Date | string;
  assignee_user_id: string | null;
  requester_display_name: string;
  requester_is_deleted: boolean;
  assignee_display_name: string | null;
  assignee_is_deleted: boolean | null;
  requester_request_count: string;
};

// P-10 is staff-only. The predicate repeats what RLS enforces, so a customer,
// a non-member and another tenant get null rather than any staff field.
export async function getStaffTicketDetail(
  verifiedClaims: VerifiedClaims | null,
  organizationId: string,
  ticketNumber: number,
): Promise<StaffTicketDetail | null> {
  if (!verifiedClaims) {
    return null;
  }

  return withUserTransaction(verifiedClaims, async (tx) => {
    const rows = await tx.execute<StaffTicketDetailRow>(
      sql`select t.id, t.number, t.subject, t.status, t.priority, t.version,
                 t.created_at, t.updated_at, t.assignee_user_id,
                 requester.display_name as requester_display_name,
                 requester.is_deleted as requester_is_deleted,
                 assignee.display_name as assignee_display_name,
                 assignee.is_deleted as assignee_is_deleted,
                 (select count(*)::text from public.tickets existing
                   where existing.organization_id = t.organization_id
                     and existing.customer_user_id = t.customer_user_id)
                   as requester_request_count
            from public.tickets t
            join public.profiles requester on requester.id = t.customer_user_id
            left join public.profiles assignee on assignee.id = t.assignee_user_id
           where t.organization_id = ${organizationId}
             and t.number = ${ticketNumber}
             and (select private.is_active_staff(t.organization_id))
           limit 1`,
      "objects",
    );
    const row = rows[0];
    if (!row) {
      return null;
    }

    return {
      id: row.id,
      number: row.number,
      subject: row.subject,
      status: row.status as TicketStatus,
      priority: row.priority as TicketPriority,
      version: row.version,
      createdAt: new Date(row.created_at).toISOString(),
      updatedAt: new Date(row.updated_at).toISOString(),
      requester: {
        displayName: row.requester_is_deleted
          ? DELETED_DISPLAY_NAME
          : row.requester_display_name,
        isDeleted: row.requester_is_deleted,
        requestCount: Number(row.requester_request_count ?? 0),
      },
      assignee:
        row.assignee_user_id === null
          ? null
          : assigneeOption(
              row.assignee_user_id,
              row.assignee_display_name,
              row.assignee_is_deleted,
            ),
    };
  });
}
