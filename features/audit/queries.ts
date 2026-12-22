import "server-only";
import { sql } from "drizzle-orm";
import {
  withUserTransaction,
  type DbTransaction,
  type VerifiedClaims,
} from "@/lib/db/with-user-transaction";
import {
  CUSTOMER_VISIBLE_TICKET_EVENTS,
  resolveAuditLogTarget,
  type AuditActor,
  type AuditPerson,
  type OrganizationAuditLogActor,
  type OrganizationAuditLogEntry,
  type TicketHistoryEvent,
} from "./domain";
import {
  AUDIT_LOG_PAGE_SIZE,
  encodeAuditLogAsOf,
  parseAuditLogAsOf,
  type AuditDateRange,
  type AuditLogFilters,
  type AuditLogSnapshot,
} from "./schemas";

export type { OrganizationAuditLogActor, OrganizationAuditLogEntry };

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

type TicketEventRow = {
  id: string;
  event_type: string;
  actor_type: string;
  actor_display_name: string | null;
  actor_is_deleted: boolean | null;
  from_status: string | null;
  to_status: string | null;
  from_priority: string | null;
  to_priority: string | null;
  from_assignee_user_id: string | null;
  to_assignee_user_id: string | null;
  created_at: Date | string;
};

type AuditEntryRow = {
  id: string;
  event_type: string;
  actor_type: string;
  actor_display_name: string | null;
  actor_is_deleted: boolean | null;
  target_display_name: string | null;
  target_is_deleted: boolean | null;
  payload: unknown;
  created_at: Date | string;
};

type ActorRow = {
  actor_user_id: string;
  display_name: string | null;
  is_deleted: boolean | null;
};

function iso(value: Date | string): string {
  return new Date(value).toISOString();
}

function textOrNull(value: unknown): string | null {
  return typeof value === "string" ? value : null;
}

// A missing or anonymised profile is the same person to the reader; the
// catalog decides how that person is labelled in each locale.
function resolvedAuditPerson(
  displayName: string | null,
  isDeleted: boolean | null,
): AuditPerson {
  return isDeleted === true || displayName === null
    ? { kind: "deleted" }
    : { kind: "user", name: displayName };
}

function resolveAssignee(
  value: string | null,
  peopleById: Map<string, AuditPerson>,
): AuditPerson | null {
  if (value === null || !UUID_PATTERN.test(value)) return null;
  return peopleById.get(value) ?? null;
}

function payloadObject(value: unknown): Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

// Relative ranges are measured back from the snapshot boundary, not request
// time: a later page request must not drop a row that was inside the window on
// first load. The snapshot clause already bounds the upper edge at asOf.
function rangeClause(range: AuditDateRange, asOf: AuditLogSnapshot | null) {
  if (!asOf) return sql``;
  switch (range) {
    case "24h":
      return sql`and e.created_at >= ${asOf.createdAt}::timestamptz - interval '24 hours'`;
    case "7d":
      return sql`and e.created_at >= ${asOf.createdAt}::timestamptz - interval '7 days'`;
    case "30d":
      return sql`and e.created_at >= ${asOf.createdAt}::timestamptz - interval '30 days'`;
    default:
      return sql``;
  }
}

function actorKindRank(actor: AuditActor): number {
  switch (actor.kind) {
    case "user":
      return 0;
    case "deleted":
      return 1;
    case "system":
      return 2;
    case "unknown":
      return 3;
  }
}

function actorName(actor: AuditActor): string {
  return actor.kind === "user" ? actor.name : "";
}

function compareActors(
  a: OrganizationAuditLogActor,
  b: OrganizationAuditLogActor,
): number {
  const rank = actorKindRank(a.actor) - actorKindRank(b.actor);
  if (rank !== 0) return rank;
  const nameA = actorName(a.actor);
  const nameB = actorName(b.actor);
  if (nameA !== nameB) return nameA < nameB ? -1 : 1;
  return a.userId < b.userId ? -1 : a.userId > b.userId ? 1 : 0;
}

// Staff get the full ticket history. A customer is scoped by RLS to their own
// tickets, and the allowlist is repeated in SQL as defence in depth so a future
// policy mistake cannot surface assignment, priority or internal-note events.
export async function listTicketEvents(
  verifiedClaims: VerifiedClaims | null,
  organizationId: string,
  ticketId: string,
): Promise<TicketHistoryEvent[]> {
  if (!verifiedClaims) {
    return [];
  }

  return withUserTransaction(verifiedClaims, async (tx) => {
    const staffRows = await tx.execute<{ is_staff: boolean }>(
      sql`select private.is_active_staff(${organizationId}) as is_staff`,
      "objects",
    );
    const isStaff = staffRows[0]?.is_staff === true;

    const rows = await tx.execute<TicketEventRow>(
      sql`select e.id,
                 e.event_type,
                 e.actor_type,
                 p.display_name as actor_display_name,
                 p.is_deleted as actor_is_deleted,
                 case when jsonb_typeof(e.payload -> 'from_status') = 'string'
                      then e.payload ->> 'from_status' end as from_status,
                 case when jsonb_typeof(e.payload -> 'to_status') = 'string'
                      then e.payload ->> 'to_status' end as to_status,
                 case when jsonb_typeof(e.payload -> 'from_priority') = 'string'
                      then e.payload ->> 'from_priority' end as from_priority,
                 case when jsonb_typeof(e.payload -> 'to_priority') = 'string'
                      then e.payload ->> 'to_priority' end as to_priority,
                 case when jsonb_typeof(e.payload -> 'from_assignee_user_id') = 'string'
                      then e.payload ->> 'from_assignee_user_id' end as from_assignee_user_id,
                 case when jsonb_typeof(e.payload -> 'to_assignee_user_id') = 'string'
                      then e.payload ->> 'to_assignee_user_id' end as to_assignee_user_id,
                 e.created_at
            from public.audit_events e
            left join public.profiles p on p.id = e.actor_user_id
           where e.organization_id = ${organizationId}
             and e.ticket_id = ${ticketId}
             ${
               isStaff
                 ? sql``
                 : sql`and e.event_type in (${sql.join(
                     CUSTOMER_VISIBLE_TICKET_EVENTS.map((type) => sql`${type}`),
                     sql`, `,
                   )})`
             }
           order by e.created_at asc, e.id asc`,
      "objects",
    );

    // Assignee ids are payload text: resolve them only after the UUID check, and
    // only for staff, who are the only viewer allowed to see assignee names.
    const assigneeIds = isStaff
      ? [
          ...new Set(
            rows
              .flatMap((row) => [
                row.from_assignee_user_id,
                row.to_assignee_user_id,
              ])
              .filter(
                (value): value is string =>
                  value !== null && UUID_PATTERN.test(value),
              ),
          ),
        ]
      : [];
    const peopleById = new Map<string, AuditPerson>();
    if (assigneeIds.length > 0) {
      const profiles = await tx.execute<{
        id: string;
        display_name: string | null;
        is_deleted: boolean | null;
      }>(
        sql`select id, display_name, is_deleted
              from public.profiles
             where id in (${sql.join(
               assigneeIds.map((id) => sql`${id}::uuid`),
               sql`, `,
             )})`,
        "objects",
      );
      for (const profile of profiles) {
        peopleById.set(
          profile.id,
          resolvedAuditPerson(profile.display_name, profile.is_deleted),
        );
      }
    }

    return rows.map((row): TicketHistoryEvent => ({
      id: row.id,
      eventType: row.event_type,
      actor:
        row.actor_type === "system"
          ? { kind: "system" }
          : resolvedAuditPerson(row.actor_display_name, row.actor_is_deleted),
      fromStatus: textOrNull(row.from_status),
      toStatus: textOrNull(row.to_status),
      fromPriority: textOrNull(row.from_priority),
      toPriority: textOrNull(row.to_priority),
      assigneeNames: {
        from: resolveAssignee(row.from_assignee_user_id, peopleById),
        to: resolveAssignee(row.to_assignee_user_id, peopleById),
      },
      createdAt: iso(row.created_at),
    }));
  });
}

export type OrganizationAuditLogPage = {
  entries: OrganizationAuditLogEntry[];
  total: number;
  page: number;
  pageCount: number;
  actors: OrganizationAuditLogActor[];
  asOf: string | null;
  hasNewer: boolean;
};

function emptyAuditLogPage(): OrganizationAuditLogPage {
  return {
    entries: [],
    total: 0,
    page: 1,
    pageCount: 0,
    actors: [],
    asOf: null,
    hasNewer: false,
  };
}

// The org-log scope, independent of the snapshot boundary: membership and
// invitation rows only, narrowed by the toolbar filters.
function auditLogScope(
  organizationId: string,
  filters: AuditLogFilters,
  asOf: AuditLogSnapshot | null,
) {
  return sql`e.organization_id = ${organizationId}
      and e.ticket_id is null
      and e.entity_type in ('membership', 'invitation')
      ${filters.type ? sql`and e.event_type = ${filters.type}` : sql``}
      ${filters.actor ? sql`and e.actor_user_id = ${filters.actor}::uuid` : sql``}
      ${rangeClause(filters.range, asOf)}`;
}

function snapshotClause(asOf: AuditLogSnapshot | null) {
  return asOf
    ? sql`and (e.created_at, e.id) <= (${asOf.createdAt}::timestamptz, ${asOf.id}::uuid)`
    : sql``;
}

// The boundary keeps all six fractional digits, so it is read as formatted
// text: a JS Date would truncate to milliseconds and lose the tie-break.
async function newestSnapshot(
  tx: DbTransaction,
  organizationId: string,
): Promise<AuditLogSnapshot | null> {
  const rows = await tx.execute<{ created_at: string; id: string }>(
    sql`select to_char(e.created_at at time zone 'UTC',
                       'YYYY-MM-DD"T"HH24:MI:SS.US"Z"') as created_at,
               e.id::text as id
          from public.audit_events e
         where e.organization_id = ${organizationId}
           and e.ticket_id is null
           and e.entity_type in ('membership', 'invitation')
         order by e.created_at desc, e.id desc
         limit 1`,
    "objects",
  );
  const row = rows[0];
  return row ? { createdAt: row.created_at, id: row.id } : null;
}

// A first visit has no boundary yet: resolve it once, then the page can
// canonicalise the URL so pagination, filters and refresh share one snapshot.
export async function resolveOrganizationAuditLogAsOf(
  verifiedClaims: VerifiedClaims | null,
  organizationId: string,
): Promise<string | null> {
  if (!verifiedClaims) return null;

  return withUserTransaction(verifiedClaims, async (tx) => {
    const allowedRows = await tx.execute<{ allowed: boolean }>(
      sql`select private.is_active_admin_or_owner(${organizationId}) as allowed`,
      "objects",
    );
    if (allowedRows[0]?.allowed !== true) return null;

    const asOf = await newestSnapshot(tx, organizationId);
    return asOf ? encodeAuditLogAsOf(asOf) : null;
  });
}

async function loadActors(
  tx: DbTransaction,
  organizationId: string,
  asOf: AuditLogSnapshot | null,
  staleActor?: string,
): Promise<OrganizationAuditLogActor[]> {
  // Actor options describe the whole snapshot, not the filtered page, so
  // changing a filter never hides the actor you need to switch to.
  const actorRows = await tx.execute<ActorRow>(
    sql`select e.actor_user_id,
               p.display_name,
               p.is_deleted
          from public.audit_events e
          left join public.profiles p on p.id = e.actor_user_id
         where e.organization_id = ${organizationId}
           and e.ticket_id is null
           and e.entity_type in ('membership', 'invitation')
           and e.actor_user_id is not null
           ${snapshotClause(asOf)}
         group by e.actor_user_id, p.display_name, p.is_deleted`,
    "objects",
  );
  const actors: OrganizationAuditLogActor[] = actorRows.map((row) => ({
    userId: row.actor_user_id,
    actor: resolvedAuditPerson(row.display_name, row.is_deleted),
  }));
  actors.sort(compareActors);
  if (staleActor && !actors.some((actor) => actor.userId === staleActor)) {
    actors.push({ userId: staleActor, actor: { kind: "unknown" } });
  }
  return actors;
}

// Toolbar-only read: the controls render from the URL while the record streams.
export async function listOrganizationAuditLogActors(
  verifiedClaims: VerifiedClaims | null,
  organizationId: string,
  filters: AuditLogFilters,
): Promise<OrganizationAuditLogActor[]> {
  if (!verifiedClaims) return [];

  return withUserTransaction(verifiedClaims, async (tx) => {
    const allowedRows = await tx.execute<{ allowed: boolean }>(
      sql`select private.is_active_admin_or_owner(${organizationId}) as allowed`,
      "objects",
    );
    if (allowedRows[0]?.allowed !== true) return [];

    const asOf =
      parseAuditLogAsOf(filters.asOf) ??
      (await newestSnapshot(tx, organizationId));
    return loadActors(tx, organizationId, asOf, filters.actor);
  });
}

// The organisation log is owner/admin only. The check is explicit in addition
// to RLS (ADR-0015), and the scope is membership/invitation rows only: ticket
// events and organization.created never reach the P-17 log.
//
// Count and rows share one asOf boundary, so an insert during the visit is
// outside both: an offset page can neither repeat nor skip a row. hasNewer
// tells the reader the log moved on.
export async function listOrganizationAuditLog(
  verifiedClaims: VerifiedClaims | null,
  organizationId: string,
  filters: AuditLogFilters,
): Promise<OrganizationAuditLogPage> {
  if (!verifiedClaims) {
    return emptyAuditLogPage();
  }

  return withUserTransaction(verifiedClaims, async (tx) => {
    const allowedRows = await tx.execute<{ allowed: boolean }>(
      sql`select private.is_active_admin_or_owner(${organizationId}) as allowed`,
      "objects",
    );
    if (allowedRows[0]?.allowed !== true) {
      return emptyAuditLogPage();
    }

    const asOf =
      parseAuditLogAsOf(filters.asOf) ??
      (await newestSnapshot(tx, organizationId));
    const where = sql`${auditLogScope(organizationId, filters, asOf)}
      ${snapshotClause(asOf)}`;

    const countRows = await tx.execute<{ total: string }>(
      sql`select count(*)::text as total
            from public.audit_events e
           where ${where}`,
      "objects",
    );
    const total = Number(countRows[0]?.total ?? 0);
    const offset = (filters.page - 1) * AUDIT_LOG_PAGE_SIZE;

    const rows = await tx.execute<AuditEntryRow>(
      sql`select e.id,
                 e.event_type,
                 e.actor_type,
                 e.payload,
                 e.created_at,
                 p.display_name as actor_display_name,
                 p.is_deleted as actor_is_deleted,
                 tp.display_name as target_display_name,
                 tp.is_deleted as target_is_deleted
            from public.audit_events e
            left join public.profiles p on p.id = e.actor_user_id
            left join public.memberships m
              on e.entity_type = 'membership'
             and m.id = e.entity_id
             and m.organization_id = e.organization_id
            left join public.profiles tp on tp.id = m.user_id
           where ${where}
           order by e.created_at desc, e.id desc
           limit ${AUDIT_LOG_PAGE_SIZE} offset ${offset}`,
      "objects",
    );

    const newerRows = asOf
      ? await tx.execute<{ has_newer: boolean }>(
          sql`select exists(
                select 1
                  from public.audit_events e
                 where ${auditLogScope(organizationId, filters, asOf)}
                   and (e.created_at, e.id) > (${asOf.createdAt}::timestamptz, ${asOf.id}::uuid)
              ) as has_newer`,
          "objects",
        )
      : [];
    const hasNewer = newerRows[0]?.has_newer === true;

    const actors = await loadActors(tx, organizationId, asOf, filters.actor);

    const entries = rows.map((row): OrganizationAuditLogEntry => {
      const payload = payloadObject(row.payload);
      const hasTargetProfile =
        row.target_display_name !== null || row.target_is_deleted !== null;
      const targetDeleted =
        hasTargetProfile &&
        (row.target_is_deleted === true || row.target_display_name === null);
      return {
        id: row.id,
        eventType: row.event_type,
        actor:
          row.actor_type === "system"
            ? { kind: "system" }
            : resolvedAuditPerson(row.actor_display_name, row.actor_is_deleted),
        target: resolveAuditLogTarget(row.event_type, payload, {
          name:
            hasTargetProfile && !targetDeleted ? row.target_display_name : null,
          deleted: targetDeleted,
        }),
        createdAt: iso(row.created_at),
      };
    });

    return {
      entries,
      total,
      page: filters.page,
      pageCount: Math.ceil(total / AUDIT_LOG_PAGE_SIZE),
      actors,
      asOf: asOf ? encodeAuditLogAsOf(asOf) : null,
      hasNewer,
    };
  });
}
