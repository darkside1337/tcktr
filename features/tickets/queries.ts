import "server-only";
import { sql, type SQL } from "drizzle-orm";
import {
  withUserTransaction,
  type DbTransaction,
  type VerifiedClaims,
} from "../../lib/db/with-user-transaction";
import {
  QUEUE_PAGE_SIZE,
  type QueueFilters,
  type TicketPriority,
  type TicketStatus,
} from "./schemas";

export type QueueTicket = {
  id: string;
  number: number;
  subject: string;
  status: TicketStatus;
  priority: TicketPriority;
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
    const like = `%${filters.q}%`;
    const numeric =
      /^(\d+)$/.exec(filters.q)?.[1] ?? /^tck-(\d+)$/i.exec(filters.q)?.[1];
    conditions.push(
      numeric
        ? sql`(t.subject ilike ${like} or t.number = ${Number(numeric)})`
        : sql`t.subject ilike ${like}`,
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

// RLS-bound read for the list region. The caller has already re-verified an
// active staff or customer membership; this query never authorizes from the
// layout, and RLS limits a customer to their own rows.
export async function listTickets(
  verifiedClaims: VerifiedClaims | null,
  organizationId: string,
  filters: QueueFilters,
): Promise<TicketListPage> {
  if (!verifiedClaims) {
    return { rows: [], ...EMPTY_SUMMARY };
  }

  return withUserTransaction(verifiedClaims, async (tx) => {
    const where = ticketWhere(organizationId, filters);

    const { total, pageCount } = await countFor(tx, where);
    const offset = (filters.page - 1) * QUEUE_PAGE_SIZE;

    const rows = await tx.execute<TicketRow>(
      sql`select t.id, t.number, t.subject, t.status, t.priority, t.updated_at
            from public.tickets t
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
  createdAt: string;
  updatedAt: string;
};

export async function getTicketDetail(
  _claims: VerifiedClaims | null,
  _organizationId: string,
  _ticketNumber: number,
): Promise<TicketDetail | null> {
  throw new Error("S-03 stub");
}
