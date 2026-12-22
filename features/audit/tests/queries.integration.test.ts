import pg from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { getPool } from "@/lib/db/client";
import { requiredEnv } from "@/tests/support/env";
import { createIntegrationRun } from "@/tests/support/integration-run";
import type {
  AuditActor,
  OrganizationAuditLogActor,
} from "@/features/audit/domain";
import {
  listOrganizationAuditLog,
  listTicketEvents,
} from "@/features/audit/queries";
import type { AuditDateRange, AuditLogFilters } from "@/features/audit/schemas";
import { claimsFor } from "@/tests/support/attachments";

const directDatabaseUrl = requiredEnv("DIRECT_DATABASE_URL");

const run = createIntegrationRun("audit-queries");
let postgres: pg.Client;

const HOUR = 3_600_000;
const DAY = 24 * HOUR;
const logNow = Date.now();

function at(offsetMs: number): Date {
  return new Date(logNow + offsetMs);
}

const ids = {
  owner: run.uuid(),
  admin: run.uuid(),
  agent: run.uuid(),
  multiAdmin: run.uuid(),
  customerA: run.uuid(),
  customerB: run.uuid(),
  outsider: run.uuid(),
  suspended: run.uuid(),
  removed: run.uuid(),
  deletedUser: run.uuid(),
  ownerB: run.uuid(),
  customerOther: run.uuid(),
  ownerC: run.uuid(),
  targetDeleted: run.uuid(),
  targetActive: run.uuid(),
  membershipDeleted: run.uuid(),
  membershipActive: run.uuid(),
  orgA: run.uuid(),
  orgB: run.uuid(),
  orgC: run.uuid(),
  orgD: run.uuid(),
  orgE: run.uuid(),
  orgF: run.uuid(),
  ticketA: run.uuid(),
  ticketB: run.uuid(),
  ticketOther: run.uuid(),
};

const slugA = run.slug("audit-queries-a");
const slugB = run.slug("audit-queries-b");
const slugC = run.slug("audit-queries-c");
const slugD = run.slug("audit-queries-d");
const slugE = run.slug("audit-queries-e");
const slugF = run.slug("audit-queries-f");

const profileNames: Record<string, string> = {
  [ids.owner]: "Audit Owner",
  [ids.admin]: "Audit Admin",
  [ids.agent]: "Audit Agent",
  [ids.multiAdmin]: "Audit Multi Admin",
  [ids.customerA]: "Audit Customer A",
  [ids.customerB]: "Audit Customer B",
  [ids.outsider]: "Missing Actor",
  [ids.suspended]: "Suspended Admin",
  [ids.removed]: "Removed Agent",
  [ids.deletedUser]: "Deleted User",
  [ids.ownerB]: "Audit Owner B",
  [ids.customerOther]: "Audit Customer Other",
  [ids.ownerC]: "Audit Owner C",
  [ids.targetDeleted]: "Deleted User",
  [ids.targetActive]: "Audit Target Active",
};

const deletedProfiles = new Set([ids.deletedUser, ids.targetDeleted]);
const invisibleProfiles = new Set([ids.outsider]);

type TicketEventSeed = {
  id: string;
  ticketId: string;
  eventType: string;
  actorUserId: string | null;
  actorType?: "user" | "system";
  payload: unknown;
  createdAt: string;
};

const tiePair = [run.uuid(), run.uuid()].sort();
const tieA = tiePair[0];
const tieB = tiePair[1];

const ticketEventSeeds: TicketEventSeed[] = [
  {
    id: run.uuid(),
    ticketId: ids.ticketA,
    eventType: "ticket.created",
    actorUserId: ids.customerA,
    payload: { number: 1, status: "open" },
    createdAt: "2026-12-05T10:00:00.000Z",
  },
  {
    id: run.uuid(),
    ticketId: ids.ticketA,
    eventType: "ticket.status_changed",
    actorUserId: ids.agent,
    payload: { from_status: "open", to_status: "in_progress" },
    createdAt: "2026-12-05T10:00:01.000Z",
  },
  {
    id: run.uuid(),
    ticketId: ids.ticketA,
    eventType: "ticket.assigned",
    actorUserId: ids.agent,
    payload: { from_assignee_user_id: null, to_assignee_user_id: ids.agent },
    createdAt: "2026-12-05T10:00:02.000Z",
  },
  {
    id: run.uuid(),
    ticketId: ids.ticketA,
    eventType: "ticket.priority_changed",
    actorUserId: ids.admin,
    payload: { from_priority: "normal", to_priority: "high" },
    createdAt: "2026-12-05T10:00:03.000Z",
  },
  {
    id: run.uuid(),
    ticketId: ids.ticketA,
    eventType: "ticket.unassigned",
    actorUserId: ids.agent,
    payload: {
      from_assignee_user_id: ids.agent,
      to_assignee_user_id: null,
    },
    createdAt: "2026-12-05T10:00:04.000Z",
  },
  {
    id: tieB,
    ticketId: ids.ticketA,
    eventType: "ticket.status_changed",
    actorUserId: ids.agent,
    payload: { from_status: "in_progress", to_status: "waiting_for_customer" },
    createdAt: "2026-12-05T10:00:05.000Z",
  },
  {
    id: tieA,
    ticketId: ids.ticketA,
    eventType: "ticket.status_changed",
    actorUserId: ids.agent,
    payload: { from_status: "waiting_for_customer", to_status: "open" },
    createdAt: "2026-12-05T10:00:05.000Z",
  },
  {
    id: run.uuid(),
    ticketId: ids.ticketA,
    eventType: "ticket.unassigned",
    actorUserId: null,
    actorType: "system",
    payload: {
      from_assignee_user_id: ids.agent,
      to_assignee_user_id: null,
    },
    createdAt: "2026-12-05T10:00:06.000Z",
  },
  {
    id: run.uuid(),
    ticketId: ids.ticketA,
    eventType: "ticket.status_changed",
    actorUserId: ids.deletedUser,
    payload: { from_status: "open", to_status: "resolved" },
    createdAt: "2026-12-05T10:00:07.000Z",
  },
  {
    id: run.uuid(),
    ticketId: ids.ticketA,
    eventType: "ticket.status_changed",
    actorUserId: ids.outsider,
    payload: { from_status: "open", to_status: "closed" },
    createdAt: "2026-12-05T10:00:08.000Z",
  },
  {
    id: run.uuid(),
    ticketId: ids.ticketA,
    eventType: "ticket.assigned",
    actorUserId: ids.agent,
    payload: { to_assignee_user_id: "not-a-uuid" },
    createdAt: "2026-12-05T10:00:09.000Z",
  },
  {
    id: run.uuid(),
    ticketId: ids.ticketA,
    eventType: "ticket.assigned",
    actorUserId: ids.agent,
    payload: { to_assignee_user_id: run.uuid() },
    createdAt: "2026-12-05T10:00:10.000Z",
  },
  {
    id: run.uuid(),
    ticketId: ids.ticketA,
    eventType: "ticket.assigned",
    actorUserId: ids.agent,
    payload: { to_assignee_user_id: ids.deletedUser },
    createdAt: "2026-12-05T10:00:11.000Z",
  },
  {
    id: run.uuid(),
    ticketId: ids.ticketA,
    eventType: "ticket.priority_changed",
    actorUserId: ids.admin,
    payload: {
      from_priority: 42,
      to_priority: ["urgent"],
      secret: "PAYLOAD_SECRET",
    },
    createdAt: "2026-12-05T10:00:12.000Z",
  },
  {
    id: run.uuid(),
    ticketId: ids.ticketA,
    eventType: "ticket.created",
    actorUserId: ids.customerA,
    payload: ["PAYLOAD_SECRET"],
    createdAt: "2026-12-05T10:00:13.000Z",
  },
  {
    id: run.uuid(),
    ticketId: ids.ticketA,
    eventType: "ticket.status_changed",
    actorUserId: ids.agent,
    payload: { from_status: null, to_status: { nested: "x" } },
    createdAt: "2026-12-05T10:00:14.000Z",
  },
  {
    id: run.uuid(),
    ticketId: ids.ticketB,
    eventType: "ticket.created",
    actorUserId: ids.customerB,
    payload: { number: 2, status: "open" },
    createdAt: "2026-12-05T10:00:15.000Z",
  },
  {
    id: run.uuid(),
    ticketId: ids.ticketOther,
    eventType: "ticket.created",
    actorUserId: ids.customerOther,
    payload: { number: 1, status: "open" },
    createdAt: "2026-12-05T10:00:16.000Z",
  },
];

const ticketAEventSeeds = ticketEventSeeds.filter(
  (seed) => seed.ticketId === ids.ticketA,
);

function compareSeeded(
  a: { id: string; createdAt: string },
  b: { id: string; createdAt: string },
): number {
  const byTime = Date.parse(a.createdAt) - Date.parse(b.createdAt);
  if (byTime !== 0) return byTime;
  return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
}

type LogSeed = {
  key: string;
  id: string;
  organizationId: string;
  eventType: string;
  entityType: "membership" | "invitation";
  actorUserId: string | null;
  actorType?: "user" | "system";
  entityId?: string;
  payload: unknown;
  createdAt: Date | string;
};

const paginationSeeds: LogSeed[] = Array.from({ length: 8 }, (_, index) => ({
  key: `page-${index + 1}`,
  id: run.uuid(),
  organizationId: ids.orgA,
  eventType: "membership.suspended",
  entityType: "membership",
  actorUserId: ids.owner,
  payload: { displayName: `Page Member ${index + 1}` },
  createdAt: at(-(10 + index) * HOUR),
}));

const logSeeds: LogSeed[] = [
  {
    key: "inside24h",
    id: run.uuid(),
    organizationId: ids.orgA,
    eventType: "membership.removed",
    entityType: "membership",
    actorUserId: ids.owner,
    payload: { displayName: "Inside 24h" },
    createdAt: at(-2 * HOUR),
  },
  {
    key: "accountDeleted",
    id: run.uuid(),
    organizationId: ids.orgA,
    eventType: "membership.account_deleted",
    entityType: "membership",
    actorUserId: ids.owner,
    payload: { displayName: "Deleted User" },
    createdAt: at(-3 * HOUR),
  },
  {
    key: "systemActor",
    id: run.uuid(),
    organizationId: ids.orgA,
    eventType: "membership.suspended",
    entityType: "membership",
    actorUserId: null,
    actorType: "system",
    payload: { displayName: "System Actor" },
    createdAt: at(-4 * HOUR),
  },
  {
    key: "deletedActor",
    id: run.uuid(),
    organizationId: ids.orgA,
    eventType: "membership.suspended",
    entityType: "membership",
    actorUserId: ids.deletedUser,
    payload: { displayName: "Deleted Actor" },
    createdAt: at(-5 * HOUR),
  },
  {
    key: "missingActor",
    id: run.uuid(),
    organizationId: ids.orgA,
    eventType: "membership.reactivated",
    entityType: "membership",
    actorUserId: ids.outsider,
    payload: { displayName: "Missing Actor" },
    createdAt: at(-6 * HOUR),
  },
  {
    key: "resolvedDeletedMember",
    id: run.uuid(),
    organizationId: ids.orgA,
    eventType: "membership.removed",
    entityType: "membership",
    entityId: ids.membershipDeleted,
    actorUserId: ids.owner,
    payload: { displayName: "Old Deleted Snapshot" },
    createdAt: at(-7 * HOUR),
  },
  {
    key: "resolvedActiveMember",
    id: run.uuid(),
    organizationId: ids.orgA,
    eventType: "membership.role_changed",
    entityType: "membership",
    entityId: ids.membershipActive,
    actorUserId: ids.admin,
    payload: { displayName: "Stale Active Snapshot" },
    createdAt: at(-9 * HOUR),
  },
  ...paginationSeeds,
  {
    key: "inviteCreated",
    id: run.uuid(),
    organizationId: ids.orgA,
    eventType: "invitation.created",
    entityType: "invitation",
    actorUserId: ids.admin,
    payload: { email: "invite@example.test", role: "agent" },
    createdAt: at(-25 * HOUR),
  },
  {
    key: "inviteRevoked",
    id: run.uuid(),
    organizationId: ids.orgA,
    eventType: "invitation.revoked",
    entityType: "invitation",
    actorUserId: ids.admin,
    payload: { email: "revoked@example.test", role: "customer" },
    createdAt: at(-8 * DAY),
  },
  {
    key: "roleChanged",
    id: run.uuid(),
    organizationId: ids.orgA,
    eventType: "membership.role_changed",
    entityType: "membership",
    actorUserId: ids.admin,
    payload: {
      displayName: "Inside 30d",
      fromRole: "agent",
      toRole: "admin",
      secret: "PAYLOAD_SECRET",
    },
    createdAt: at(-29 * DAY),
  },
  {
    key: "outside30d",
    id: run.uuid(),
    organizationId: ids.orgA,
    eventType: "membership.reactivated",
    entityType: "membership",
    actorUserId: ids.owner,
    payload: { displayName: "Outside 30d" },
    createdAt: at(-31 * DAY),
  },
];

const orgBLogSeed: LogSeed = {
  key: "orgB",
  id: run.uuid(),
  organizationId: ids.orgB,
  eventType: "membership.removed",
  entityType: "membership",
  actorUserId: ids.ownerB,
  payload: { displayName: "Other Org Member" },
  createdAt: at(-1 * HOUR),
};

// Snapshot-boundary fixtures live in their own organisation so inserting a
// newer event mid-test cannot disturb the exact counts of the orgA suites. The
// newest row carries real microseconds: the boundary must keep them, because
// two rows can share a millisecond and still order by microseconds.
const snapshotNewestId = run.uuid();
const snapshotMicros = at(-30 * 60_000)
  .toISOString()
  .replace(/\.\d{3}Z$/, ".123456Z");
const snapshotSeeds: LogSeed[] = [
  {
    key: "snapshot-newest",
    id: snapshotNewestId,
    organizationId: ids.orgD,
    eventType: "membership.suspended",
    entityType: "membership",
    actorUserId: ids.ownerC,
    payload: { displayName: "Snapshot Newest" },
    createdAt: snapshotMicros,
  },
  ...Array.from({ length: 9 }, (_, index) => {
    const invitation = index % 2 === 0;
    return {
      key: `snapshot-${index + 2}`,
      id: run.uuid(),
      organizationId: ids.orgD,
      eventType: invitation ? "invitation.created" : "membership.removed",
      entityType: (invitation ? "invitation" : "membership") as
        "invitation" | "membership",
      actorUserId: index % 3 === 0 ? ids.admin : ids.ownerC,
      payload: invitation
        ? { email: `snapshot${index + 2}@example.test`, role: "agent" }
        : { displayName: `Snapshot Member ${index + 2}` },
      createdAt: at(-(index + 2) * HOUR),
    };
  }),
];

function expectedSnapshotRows(): LogSeed[] {
  return [...snapshotSeeds].sort((a, b) => {
    const byTime =
      new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
    if (byTime !== 0) return byTime;
    return a.id < b.id ? 1 : a.id > b.id ? -1 : 0;
  });
}

// Relative ranges are pinned to the snapshot boundary, so the edge fixtures
// are placed from a fixed anchor rather than from request time.
const rangeAnchor = at(-1 * HOUR);
const rangeEdgeSeeds: LogSeed[] = [
  {
    key: "range-newest",
    id: run.uuid(),
    organizationId: ids.orgE,
    eventType: "membership.suspended",
    entityType: "membership",
    actorUserId: ids.ownerC,
    payload: { displayName: "Range Newest" },
    createdAt: rangeAnchor,
  },
  ...Array.from({ length: 8 }, (_, index): LogSeed => {
    return {
      key: `range-filler-${index + 1}`,
      id: run.uuid(),
      organizationId: ids.orgE,
      eventType: "membership.suspended",
      entityType: "membership",
      actorUserId: ids.ownerC,
      payload: { displayName: `Range Filler ${index + 1}` },
      createdAt: at(-(index + 2) * HOUR),
    };
  }),
  {
    key: "range-24h-boundary",
    id: run.uuid(),
    organizationId: ids.orgE,
    eventType: "membership.suspended",
    entityType: "membership",
    actorUserId: ids.ownerC,
    payload: { displayName: "Range 24h Boundary" },
    createdAt: at(-25 * HOUR),
  },
  {
    key: "range-24h-outside",
    id: run.uuid(),
    organizationId: ids.orgE,
    eventType: "membership.suspended",
    entityType: "membership",
    actorUserId: ids.ownerC,
    payload: { displayName: "Range 24h Outside" },
    createdAt: at(-25 * HOUR - 60_000),
  },
  {
    key: "range-7d-inside",
    id: run.uuid(),
    organizationId: ids.orgE,
    eventType: "membership.suspended",
    entityType: "membership",
    actorUserId: ids.ownerC,
    payload: { displayName: "Range 7d Inside" },
    createdAt: new Date(rangeAnchor.getTime() - 7 * DAY + HOUR),
  },
  {
    key: "range-7d-outside",
    id: run.uuid(),
    organizationId: ids.orgE,
    eventType: "membership.suspended",
    entityType: "membership",
    actorUserId: ids.ownerC,
    payload: { displayName: "Range 7d Outside" },
    createdAt: new Date(rangeAnchor.getTime() - 7 * DAY - HOUR),
  },
];

// Every event here is 40 days old: a request-time now() window would be empty,
// while a window pinned to the snapshot still sees the rows around the anchor.
const oldAnchor = at(-40 * DAY);
const oldAnchorSeeds: LogSeed[] = [
  {
    key: "old-anchor-newest",
    id: run.uuid(),
    organizationId: ids.orgF,
    eventType: "membership.removed",
    entityType: "membership",
    actorUserId: ids.ownerC,
    payload: { displayName: "Old Anchor Newest" },
    createdAt: oldAnchor,
  },
  {
    key: "old-anchor-inside",
    id: run.uuid(),
    organizationId: ids.orgF,
    eventType: "membership.removed",
    entityType: "membership",
    actorUserId: ids.ownerC,
    payload: { displayName: "Old Anchor Inside" },
    createdAt: new Date(oldAnchor.getTime() - 23 * HOUR),
  },
  {
    key: "old-anchor-outside",
    id: run.uuid(),
    organizationId: ids.orgF,
    eventType: "membership.removed",
    entityType: "membership",
    actorUserId: ids.ownerC,
    payload: { displayName: "Old Anchor Outside" },
    createdAt: new Date(oldAnchor.getTime() - 25 * HOUR),
  },
];

function seedId(seeds: LogSeed[], key: string): string {
  const seed = seeds.find((row) => row.key === key);
  if (!seed) throw new Error(`missing seed ${key}`);
  return seed.id;
}

function sortedIds(seeds: LogSeed[]): string[] {
  return [...seeds]
    .sort((a, b) => {
      const byTime =
        new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
      if (byTime !== 0) return byTime;
      return a.id < b.id ? 1 : a.id > b.id ? -1 : 0;
    })
    .map((seed) => seed.id);
}

const organizationCreatedSeed = {
  id: run.uuid(),
  organizationId: ids.orgA,
  actorUserId: ids.customerA,
  payload: { name: "Audit Queries A", slug: slugA },
};

async function seedAudit(seed: {
  id: string;
  organizationId: string;
  ticketId?: string | null;
  actorUserId?: string | null;
  actorType?: "user" | "system";
  entityType: "organization" | "ticket" | "membership" | "invitation";
  entityId?: string;
  eventType: string;
  payload: unknown;
  createdAt: Date | string;
}): Promise<void> {
  await postgres.query(
    `insert into public.audit_events
       (id, organization_id, ticket_id, actor_user_id, actor_type,
        entity_type, entity_id, event_type, payload, created_at)
     values ($1, $2, $3, $4, $5, $6, $7, $8, $9::jsonb, $10)`,
    [
      seed.id,
      seed.organizationId,
      seed.ticketId ?? null,
      seed.actorUserId ?? null,
      seed.actorType ?? "user",
      seed.entityType,
      seed.entityId ?? run.uuid(),
      seed.eventType,
      JSON.stringify(seed.payload),
      seed.createdAt,
    ],
  );
  run.track("audit_events", seed.id);
}

// The newest log row is the snapshot anchor the query pins itself to.
const newestLogAt = Math.max(
  ...logSeeds.map((seed) => new Date(seed.createdAt).getTime()),
);

function inRange(createdAt: number, range: AuditDateRange): boolean {
  if (range === "all") return true;
  const window = range === "24h" ? DAY : range === "7d" ? 7 * DAY : 30 * DAY;
  return createdAt >= newestLogAt - window && createdAt <= newestLogAt;
}

function expectedLogRows(filters: {
  type?: string;
  actor?: string;
  range?: AuditDateRange;
}): LogSeed[] {
  return logSeeds
    .filter(
      (seed) =>
        (!filters.type || seed.eventType === filters.type) &&
        (!filters.actor || seed.actorUserId === filters.actor) &&
        inRange(new Date(seed.createdAt).getTime(), filters.range ?? "all"),
    )
    .sort((a, b) => {
      const byTime =
        new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
      if (byTime !== 0) return byTime;
      return a.id < b.id ? 1 : a.id > b.id ? -1 : 0;
    });
}

function expectedActorFor(userId: string): AuditActor {
  return deletedProfiles.has(userId) || invisibleProfiles.has(userId)
    ? { kind: "deleted" }
    : { kind: "user", name: profileNames[userId] };
}

function actorRank(actor: AuditActor): number {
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

function expectedActors(staleActor?: string): OrganizationAuditLogActor[] {
  const userIds = new Set(
    logSeeds
      .map((seed) => seed.actorUserId)
      .filter((userId): userId is string => userId !== null),
  );
  const actors = [...userIds].map((userId) => ({
    userId,
    actor: expectedActorFor(userId),
  }));
  if (staleActor && !userIds.has(staleActor)) {
    actors.push({ userId: staleActor, actor: { kind: "unknown" } });
  }
  return actors.sort((a, b) => {
    const rank = actorRank(a.actor) - actorRank(b.actor);
    if (rank !== 0) return rank;
    const nameA = a.actor.kind === "user" ? a.actor.name : "";
    const nameB = b.actor.kind === "user" ? b.actor.name : "";
    if (nameA !== nameB) return nameA < nameB ? -1 : 1;
    return a.userId < b.userId ? -1 : a.userId > b.userId ? 1 : 0;
  });
}

const DEFAULTS: AuditLogFilters = {
  type: undefined,
  actor: undefined,
  range: "all",
  page: 1,
};

const EMPTY_PAGE = {
  entries: [],
  total: 0,
  page: 1,
  pageCount: 0,
  actors: [],
  asOf: null,
  hasNewer: false,
};

beforeAll(async () => {
  postgres = new pg.Client({ connectionString: directDatabaseUrl });
  await postgres.connect();

  for (const profileId of Object.keys(profileNames)) {
    run.trackProfile(profileId);
  }
  for (const organizationId of [
    ids.orgA,
    ids.orgB,
    ids.orgC,
    ids.orgD,
    ids.orgE,
    ids.orgF,
  ]) {
    run.trackOrganization(organizationId);
  }
  for (const ticketId of [ids.ticketA, ids.ticketB, ids.ticketOther]) {
    run.track("tickets", ticketId);
  }
  run.track("organization_slugs", slugA);
  run.track("organization_slugs", slugB);
  run.track("organization_slugs", slugC);
  run.track("organization_slugs", slugD);
  run.track("organization_slugs", slugE);
  run.track("organization_slugs", slugF);

  const profileIds = Object.keys(profileNames);
  await postgres.query(
    `insert into public.profiles (id, display_name, is_deleted)
     select unnest($1::uuid[]), unnest($2::text[]), unnest($3::boolean[])`,
    [
      profileIds,
      profileIds.map((id) => profileNames[id]),
      profileIds.map((id) => deletedProfiles.has(id)),
    ],
  );
  await postgres.query(
    `insert into public.organizations (id, name, slug) values
       ($1, 'Audit Queries A', $4),
       ($2, 'Audit Queries B', $5),
       ($3, 'Audit Queries C', $6)`,
    [ids.orgA, ids.orgB, ids.orgC, slugA, slugB, slugC],
  );
  await postgres.query(
    `insert into public.organization_slugs (slug, organization_id) values
       ($1, $4), ($2, $5), ($3, $6)`,
    [slugA, slugB, slugC, ids.orgA, ids.orgB, ids.orgC],
  );
  await postgres.query(
    `insert into public.organizations (id, name, slug) values ($1, 'Audit Queries D', $2)`,
    [ids.orgD, slugD],
  );
  await postgres.query(
    `insert into public.organization_slugs (slug, organization_id) values ($1, $2)`,
    [slugD, ids.orgD],
  );
  await postgres.query(
    `insert into public.memberships (organization_id, user_id, role, status)
     values ($1, $2, 'owner', 'active')`,
    [ids.orgD, ids.ownerC],
  );
  await postgres.query(
    `insert into public.organizations (id, name, slug) values
       ($1, 'Audit Queries E', $3),
       ($2, 'Audit Queries F', $4)`,
    [ids.orgE, ids.orgF, slugE, slugF],
  );
  await postgres.query(
    `insert into public.organization_slugs (slug, organization_id) values
       ($1, $3), ($2, $4)`,
    [slugE, slugF, ids.orgE, ids.orgF],
  );
  await postgres.query(
    `insert into public.memberships (organization_id, user_id, role, status) values
       ($1, $3, 'owner', 'active'),
       ($2, $3, 'owner', 'active')`,
    [ids.orgE, ids.orgF, ids.ownerC],
  );
  await postgres.query(
    `insert into public.memberships (organization_id, user_id, role, status) values
       ($1, $3, 'owner', 'active'),
       ($1, $4, 'admin', 'active'),
       ($1, $5, 'agent', 'active'),
       ($1, $6, 'admin', 'active'),
       ($1, $7, 'customer', 'active'),
       ($1, $8, 'customer', 'active'),
       ($1, $9, 'admin', 'suspended'),
       ($1, $10, 'agent', 'removed'),
       ($1, $11, 'agent', 'active'),
       ($2, $12, 'owner', 'active'),
       ($2, $13, 'customer', 'active'),
       ($2, $14, 'admin', 'active'),
       ($16, $15, 'owner', 'active')`,
    [
      ids.orgA,
      ids.orgB,
      ids.owner,
      ids.admin,
      ids.agent,
      ids.multiAdmin,
      ids.customerA,
      ids.customerB,
      ids.suspended,
      ids.removed,
      ids.deletedUser,
      ids.ownerB,
      ids.customerOther,
      ids.multiAdmin,
      ids.ownerC,
      ids.orgC,
    ],
  );
  await postgres.query(
    `insert into public.memberships (id, organization_id, user_id, role, status) values
       ($1, $3, $4, 'customer', 'deleted_user'),
       ($2, $3, $5, 'customer', 'active')`,
    [
      ids.membershipDeleted,
      ids.membershipActive,
      ids.orgA,
      ids.targetDeleted,
      ids.targetActive,
    ],
  );
  await postgres.query(
    `insert into public.tickets
       (id, organization_id, number, customer_user_id, assignee_user_id, subject, status)
     values
       ($1, $4, 1, $6, $7, 'Audit ticket A', 'open'),
       ($2, $4, 2, $8, null, 'Audit ticket B', 'open'),
       ($3, $5, 1, $9, null, 'Audit ticket other', 'open')`,
    [
      ids.ticketA,
      ids.ticketB,
      ids.ticketOther,
      ids.orgA,
      ids.orgB,
      ids.customerA,
      ids.agent,
      ids.customerB,
      ids.customerOther,
    ],
  );

  for (const seed of ticketEventSeeds) {
    await seedAudit({
      ...seed,
      organizationId: seed.ticketId === ids.ticketOther ? ids.orgB : ids.orgA,
      entityType: "ticket",
      entityId: seed.ticketId,
      actorType: seed.actorType,
    });
  }
  for (const seed of logSeeds) {
    await seedAudit(seed);
  }
  for (const seed of snapshotSeeds) {
    await seedAudit(seed);
  }
  for (const seed of rangeEdgeSeeds) {
    await seedAudit(seed);
  }
  for (const seed of oldAnchorSeeds) {
    await seedAudit(seed);
  }
  await seedAudit(orgBLogSeed);
  await seedAudit({
    id: organizationCreatedSeed.id,
    organizationId: organizationCreatedSeed.organizationId,
    actorUserId: organizationCreatedSeed.actorUserId,
    entityType: "organization",
    entityId: organizationCreatedSeed.organizationId,
    eventType: "organization.created",
    payload: organizationCreatedSeed.payload,
    createdAt: at(-30 * 60_000),
  });
});

afterAll(async () => {
  await run.cleanup({ db: postgres });
  await postgres?.end();
  await getPool().end();
});

describe("listTicketEvents", () => {
  it("returns nothing without claims", async () => {
    expect(await listTicketEvents(null, ids.orgA, ids.ticketA)).toEqual([]);
  });

  it("returns every ticket event to staff in created_at, id order", async () => {
    const events = await listTicketEvents(
      claimsFor(ids.agent),
      ids.orgA,
      ids.ticketA,
    );

    const expected = [...ticketAEventSeeds]
      .sort(compareSeeded)
      .map((s) => s.id);
    expect(events.map((event) => event.id)).toEqual(expected);
    const times = events.map((event) => Date.parse(event.createdAt));
    expect(times).toEqual([...times].sort((a, b) => a - b));
    expect(
      events.filter((event) => tiePair.includes(event.id)).map((e) => e.id),
    ).toEqual(tiePair);
    expect(events).toHaveLength(ticketAEventSeeds.length);
  });

  it("returns the narrow render shape and never the raw payload", async () => {
    const events = await listTicketEvents(
      claimsFor(ids.owner),
      ids.orgA,
      ids.ticketA,
    );

    for (const event of events) {
      expect(Object.keys(event).sort()).toEqual(
        [
          "actor",
          "assigneeNames",
          "createdAt",
          "eventType",
          "fromPriority",
          "fromStatus",
          "id",
          "toPriority",
          "toStatus",
        ].sort(),
      );
    }
    const serialized = JSON.stringify(events);
    expect(serialized).not.toContain("PAYLOAD_SECRET");
    expect(serialized).not.toContain('"payload"');
    expect(serialized).not.toContain('"secret"');
  });

  it("maps actors, assignees and typed payload fields", async () => {
    const events = await listTicketEvents(
      claimsFor(ids.admin),
      ids.orgA,
      ids.ticketA,
    );
    const byId = new Map(events.map((event) => [event.id, event]));
    const seed = (predicate: (seed: TicketEventSeed) => boolean) => {
      const match = ticketAEventSeeds.find(predicate);
      if (!match) throw new Error("missing ticket event seed");
      return byId.get(match.id)!;
    };

    expect(
      seed((s) => s.eventType === "ticket.created" && s.payload !== null),
    ).toMatchObject({
      actor: { kind: "user", name: "Audit Customer A" },
    });
    expect(
      seed(
        (s) => s.eventType === "ticket.status_changed" && s.payload !== null,
      ),
    ).toMatchObject({
      fromStatus: "open",
      toStatus: "in_progress",
    });
    expect(
      seed(
        (s) =>
          s.eventType === "ticket.priority_changed" &&
          s.actorUserId === ids.admin,
      ),
    ).toMatchObject({
      fromPriority: "normal",
      toPriority: "high",
      actor: { kind: "user", name: "Audit Admin" },
    });
    expect(
      seed(
        (s) =>
          s.eventType === "ticket.assigned" &&
          typeof s.payload === "object" &&
          s.payload !== null &&
          (s.payload as { to_assignee_user_id?: unknown })
            .to_assignee_user_id === ids.agent,
      ),
    ).toMatchObject({
      assigneeNames: {
        from: null,
        to: { kind: "user", name: "Audit Agent" },
      },
    });
    expect(
      seed(
        (s) => s.eventType === "ticket.unassigned" && s.actorType !== "system",
      ),
    ).toMatchObject({
      assigneeNames: {
        from: { kind: "user", name: "Audit Agent" },
        to: null,
      },
    });
    expect(seed((s) => s.actorType === "system")).toMatchObject({
      actor: { kind: "system" },
    });
    expect(seed((s) => s.actorUserId === ids.deletedUser)).toMatchObject({
      actor: { kind: "deleted" },
    });
    expect(seed((s) => s.actorUserId === ids.outsider)).toMatchObject({
      actor: { kind: "deleted" },
    });
    expect(
      seed(
        (s) =>
          s.eventType === "ticket.assigned" &&
          (s.payload as { to_assignee_user_id?: unknown })
            .to_assignee_user_id === ids.deletedUser,
      ),
    ).toMatchObject({
      assigneeNames: {
        from: null,
        to: { kind: "deleted" },
      },
    });
  });

  it("nulls a malformed or unresolvable assignee uuid without failing", async () => {
    const events = await listTicketEvents(
      claimsFor(ids.owner),
      ids.orgA,
      ids.ticketA,
    );
    const assigned = ticketAEventSeeds.filter(
      (seed) => seed.eventType === "ticket.assigned",
    );
    const malformed = assigned.find(
      (seed) =>
        (seed.payload as { to_assignee_user_id?: unknown })
          .to_assignee_user_id === "not-a-uuid",
    )!;
    const unknown = assigned.find((seed) => {
      const value = (seed.payload as { to_assignee_user_id?: unknown })
        .to_assignee_user_id;
      return (
        typeof value === "string" &&
        value !== ids.agent &&
        value !== ids.deletedUser &&
        value !== "not-a-uuid"
      );
    })!;

    const byId = new Map(events.map((event) => [event.id, event]));
    expect(byId.get(malformed.id)?.assigneeNames.to).toBeNull();
    expect(byId.get(unknown.id)?.assigneeNames.to).toBeNull();
  });

  it("nulls wrong payload types instead of leaking them", async () => {
    const events = await listTicketEvents(
      claimsFor(ids.owner),
      ids.orgA,
      ids.ticketA,
    );
    const crud = ticketAEventSeeds.find(
      (seed) =>
        typeof seed.payload === "object" &&
        seed.payload !== null &&
        "secret" in seed.payload,
    )!;
    const event = events.find((row) => row.id === crud.id)!;
    expect(event.fromPriority).toBeNull();
    expect(event.toPriority).toBeNull();
  });

  it("returns only allowlisted events and no assignee names to the ticket customer", async () => {
    const events = await listTicketEvents(
      claimsFor(ids.customerA),
      ids.orgA,
      ids.ticketA,
    );

    const expected = ticketAEventSeeds
      .filter((seed) =>
        ["ticket.created", "ticket.status_changed"].includes(seed.eventType),
      )
      .sort(compareSeeded)
      .map((seed) => seed.id);
    expect(events.map((event) => event.id)).toEqual(expected);
    expect(
      events.every(
        (event) =>
          event.assigneeNames.from === null && event.assigneeNames.to === null,
      ),
    ).toBe(true);
    expect(events.map((event) => event.eventType)).toEqual(
      expect.arrayContaining(["ticket.created", "ticket.status_changed"]),
    );
  });

  it.each([
    ["another customer", () => claimsFor(ids.customerB), () => ids.ticketA],
    ["an outsider", () => claimsFor(ids.outsider), () => ids.ticketA],
    ["a suspended member", () => claimsFor(ids.suspended), () => ids.ticketA],
    ["a removed member", () => claimsFor(ids.removed), () => ids.ticketA],
    ["another tenant's owner", () => claimsFor(ids.ownerB), () => ids.ticketA],
    [
      "a staff member on another tenant's ticket",
      () => claimsFor(ids.owner),
      () => ids.ticketOther,
    ],
  ])("returns nothing to %s", async (_name, claims, ticket) => {
    expect(await listTicketEvents(claims(), ids.orgA, ticket())).toEqual([]);
  });
});

describe("listOrganizationAuditLog", () => {
  it("returns the exact empty page without claims", async () => {
    expect(
      await listOrganizationAuditLog(null, ids.orgA, {
        ...DEFAULTS,
        page: 5,
      }),
    ).toEqual(EMPTY_PAGE);
  });

  it.each([
    ["an agent", () => claimsFor(ids.agent)],
    ["a customer", () => claimsFor(ids.customerA)],
    ["an outsider", () => claimsFor(ids.outsider)],
    ["a suspended admin", () => claimsFor(ids.suspended)],
    ["a removed agent", () => claimsFor(ids.removed)],
  ])("returns the exact empty page to %s", async (_name, claims) => {
    expect(
      await listOrganizationAuditLog(claims(), ids.orgA, {
        ...DEFAULTS,
        page: 3,
      }),
    ).toEqual(EMPTY_PAGE);
  });

  it("lists invitation and membership rows newest first to owners and admins", async () => {
    for (const userId of [ids.owner, ids.admin]) {
      const page = await listOrganizationAuditLog(
        claimsFor(userId),
        ids.orgA,
        DEFAULTS,
      );
      const expected = expectedLogRows({});
      expect(page.total).toBe(expected.length);
      expect(page.page).toBe(1);
      expect(page.pageCount).toBe(Math.ceil(expected.length / 8));
      expect(page.entries.map((entry) => entry.id)).toEqual(
        expected.slice(0, 8).map((seed) => seed.id),
      );
      expect(page.entries.map((entry) => entry.eventType)).toContain(
        "membership.removed",
      );
    }

    const pageTwo = await listOrganizationAuditLog(
      claimsFor(ids.owner),
      ids.orgA,
      { ...DEFAULTS, page: 2 },
    );
    expect(pageTwo.entries.map((entry) => entry.eventType)).toContain(
      "invitation.created",
    );
  });

  it("excludes organization.created and ticket events from entries, total and actors", async () => {
    const page = await listOrganizationAuditLog(
      claimsFor(ids.owner),
      ids.orgA,
      DEFAULTS,
    );

    expect(page.total).toBe(logSeeds.length);
    const entryIds = page.entries.map((entry) => entry.id);
    expect(entryIds).not.toContain(organizationCreatedSeed.id);
    for (const seed of ticketAEventSeeds) {
      expect(entryIds).not.toContain(seed.id);
    }
    expect(page.actors.map((actor) => actor.userId)).not.toContain(
      ids.customerA,
    );
  });

  it("scopes to the requested organisation for a user who administers two", async () => {
    const pageA = await listOrganizationAuditLog(
      claimsFor(ids.multiAdmin),
      ids.orgA,
      DEFAULTS,
    );
    expect(pageA.total).toBe(logSeeds.length);
    expect(pageA.entries.map((entry) => entry.id)).not.toContain(
      orgBLogSeed.id,
    );

    const pageB = await listOrganizationAuditLog(
      claimsFor(ids.multiAdmin),
      ids.orgB,
      DEFAULTS,
    );
    expect(pageB.total).toBe(1);
    expect(pageB.entries.map((entry) => entry.id)).toEqual([orgBLogSeed.id]);
    expect(pageB.actors).toEqual([
      { userId: ids.ownerB, actor: { kind: "user", name: "Audit Owner B" } },
    ]);
  });

  it("returns nothing when an owner reads another organisation", async () => {
    const page = await listOrganizationAuditLog(
      claimsFor(ids.owner),
      ids.orgB,
      DEFAULTS,
    );
    expect(page).toEqual(EMPTY_PAGE);
  });

  it.each([
    ["type only", { type: "invitation.created" as const }],
    ["actor only", { actor: ids.admin }],
    ["range 24h", { range: "24h" as const }],
    ["range 7d", { range: "7d" as const }],
    ["range 30d", { range: "30d" as const }],
    ["range all", { range: "all" as const }],
    [
      "type + actor",
      { type: "membership.suspended" as const, actor: ids.owner },
    ],
    [
      "type + range",
      { type: "membership.suspended" as const, range: "24h" as const },
    ],
    ["actor + range", { actor: ids.owner, range: "7d" as const }],
    [
      "all three",
      {
        type: "membership.suspended" as const,
        actor: ids.owner,
        range: "24h" as const,
      },
    ],
  ])("applies the %s filter", async (_name, filters) => {
    const page = await listOrganizationAuditLog(
      claimsFor(ids.owner),
      ids.orgA,
      { ...DEFAULTS, ...filters },
    );
    const expected = expectedLogRows(filters);
    expect(page.total).toBe(expected.length);
    expect(page.pageCount).toBe(Math.ceil(expected.length / 8));
    expect(page.entries.map((entry) => entry.id)).toEqual(
      expected.slice(0, 8).map((seed) => seed.id),
    );
  });

  it("keeps actor options from the unfiltered base scope and appends a stale Unknown actor", async () => {
    const filtered = await listOrganizationAuditLog(
      claimsFor(ids.owner),
      ids.orgA,
      { ...DEFAULTS, type: "invitation.created" },
    );
    expect(filtered.actors).toEqual(expectedActors());

    const staleActor = run.uuid();
    const stale = await listOrganizationAuditLog(
      claimsFor(ids.owner),
      ids.orgA,
      { ...DEFAULTS, actor: staleActor },
    );
    expect(stale.entries).toEqual([]);
    expect(stale.total).toBe(0);
    expect(stale.pageCount).toBe(0);
    expect(stale.actors).toEqual(expectedActors(staleActor));
    expect(stale.actors.at(-1)).toEqual({
      userId: staleActor,
      actor: { kind: "unknown" },
    });
  });

  it("computes actors from every org-log row, excluding system actors", async () => {
    const page = await listOrganizationAuditLog(
      claimsFor(ids.owner),
      ids.orgA,
      DEFAULTS,
    );
    expect(page.actors).toEqual(expectedActors());
    expect(page.actors.map((actor) => actor.actor.kind)).toContain("deleted");
    expect(page.actors.map((actor) => actor.actor.kind)).not.toContain(
      "system",
    );
    expect(page.actors).toHaveLength(4);
  });

  it("pages eight rows at a time, echoes the page and handles a page past the end", async () => {
    const expected = expectedLogRows({});
    const pageTwo = await listOrganizationAuditLog(
      claimsFor(ids.owner),
      ids.orgA,
      { ...DEFAULTS, page: 2 },
    );
    expect(pageTwo.page).toBe(2);
    expect(pageTwo.total).toBe(expected.length);
    expect(pageTwo.pageCount).toBe(3);
    expect(pageTwo.entries.map((entry) => entry.id)).toEqual(
      expected.slice(8, 16).map((seed) => seed.id),
    );

    const pageThree = await listOrganizationAuditLog(
      claimsFor(ids.owner),
      ids.orgA,
      { ...DEFAULTS, page: 3 },
    );
    expect(pageThree.entries.map((entry) => entry.id)).toEqual(
      expected.slice(16).map((seed) => seed.id),
    );

    const pastEnd = await listOrganizationAuditLog(
      claimsFor(ids.owner),
      ids.orgA,
      { ...DEFAULTS, page: 4 },
    );
    expect(pastEnd.entries).toEqual([]);
    expect(pastEnd.total).toBe(expected.length);
    expect(pastEnd.page).toBe(4);
    expect(pastEnd.pageCount).toBe(3);
    expect(pastEnd.actors).toEqual(expectedActors());
  });

  it("returns pageCount 0 for an organisation with no events", async () => {
    const page = await listOrganizationAuditLog(
      claimsFor(ids.ownerC),
      ids.orgC,
      { ...DEFAULTS, page: 2 },
    );
    expect(page).toEqual({
      entries: [],
      total: 0,
      page: 2,
      pageCount: 0,
      actors: [],
      asOf: null,
      hasNewer: false,
    });
  });

  it("maps action, target and actor copy without exposing raw payload", async () => {
    const page = await listOrganizationAuditLog(
      claimsFor(ids.owner),
      ids.orgA,
      DEFAULTS,
    );
    const byId = new Map(page.entries.map((entry) => [entry.id, entry]));
    const seed = (key: string) => {
      const match = logSeeds.find((row) => row.key === key);
      if (!match) throw new Error(`missing log seed ${key}`);
      return byId.get(match.id)!;
    };

    expect(seed("inside24h")).toMatchObject({
      eventType: "membership.removed",
      actor: { kind: "user", name: "Audit Owner" },
      target: {
        kind: "membership",
        name: "Inside 24h",
        email: null,
        deleted: false,
      },
    });
    expect(seed("accountDeleted")).toMatchObject({
      eventType: "membership.account_deleted",
      actor: { kind: "user", name: "Audit Owner" },
      target: {
        kind: "membership",
        name: "Deleted User",
        email: null,
        deleted: false,
      },
    });
    expect(seed("systemActor")).toMatchObject({
      actor: { kind: "system" },
      target: {
        kind: "membership",
        name: "System Actor",
        email: null,
        deleted: false,
      },
    });
    expect(seed("deletedActor")).toMatchObject({
      actor: { kind: "deleted" },
      target: {
        kind: "membership",
        name: "Deleted Actor",
        email: null,
        deleted: false,
      },
    });
    expect(seed("missingActor")).toMatchObject({
      actor: { kind: "deleted" },
      target: {
        kind: "membership",
        name: "Missing Actor",
        email: null,
        deleted: false,
      },
    });
    expect(seed("resolvedDeletedMember")).toMatchObject({
      target: {
        kind: "membership",
        name: null,
        email: null,
        deleted: true,
      },
    });
    expect(seed("resolvedActiveMember")).toMatchObject({
      target: {
        kind: "membership",
        name: "Audit Target Active",
        email: null,
        deleted: false,
      },
    });

    const invite = await listOrganizationAuditLog(
      claimsFor(ids.owner),
      ids.orgA,
      { ...DEFAULTS, type: "invitation.created" },
    );
    expect(invite.entries).toHaveLength(1);
    expect(invite.entries[0]).toMatchObject({
      actor: { kind: "user", name: "Audit Admin" },
      target: {
        kind: "invitation",
        email: "invite@example.test",
        role: "agent",
      },
      createdAt: at(-25 * HOUR).toISOString(),
    });
    expect(invite.entries[0].id).toBe(
      logSeeds.find((row) => row.key === "inviteCreated")!.id,
    );

    const serialized = JSON.stringify(page);
    expect(serialized).not.toContain("PAYLOAD_SECRET");
    expect(serialized).not.toContain("fromRole");
    expect(serialized).not.toContain("toRole");
  });
});

describe("listOrganizationAuditLog snapshot boundary", () => {
  const insertedId = run.uuid();
  let baselineAsOf: string;

  // The baseline is the first load's boundary; the insert then stands in for
  // activity that arrives while the reader is between page 1 and page 2.
  beforeAll(async () => {
    const baseline = await listOrganizationAuditLog(
      claimsFor(ids.ownerC),
      ids.orgD,
      DEFAULTS,
    );
    if (!baseline.asOf) throw new Error("expected a snapshot boundary");
    baselineAsOf = baseline.asOf;

    await seedAudit({
      id: insertedId,
      organizationId: ids.orgD,
      eventType: "invitation.created",
      entityType: "invitation",
      actorUserId: ids.ownerC,
      payload: { email: "after-boundary@example.test", role: "agent" },
      createdAt: at(0),
    });
  });

  it("encodes the newest (created_at, id) with microsecond precision", () => {
    expect(baselineAsOf).toBe(`${snapshotMicros}_${snapshotNewestId}`);
  });

  it("neither repeats nor skips rows across pages and keeps the total consistent", async () => {
    const expected = expectedSnapshotRows();
    const pageOne = await listOrganizationAuditLog(
      claimsFor(ids.ownerC),
      ids.orgD,
      { ...DEFAULTS, asOf: baselineAsOf },
    );
    const pageTwo = await listOrganizationAuditLog(
      claimsFor(ids.ownerC),
      ids.orgD,
      { ...DEFAULTS, asOf: baselineAsOf, page: 2 },
    );

    for (const page of [pageOne, pageTwo]) {
      expect(page.total).toBe(snapshotSeeds.length);
      expect(page.pageCount).toBe(2);
      expect(page.asOf).toBe(baselineAsOf);
      expect(page.hasNewer).toBe(true);
    }

    const idsSeen = [...pageOne.entries, ...pageTwo.entries].map(
      (entry) => entry.id,
    );
    expect(idsSeen).toEqual(expected.map((seed) => seed.id));
    expect(new Set(idsSeen).size).toBe(idsSeen.length);
    expect(idsSeen).not.toContain(insertedId);
    expect(idsSeen).toHaveLength(pageOne.total);
  });

  it("clears the boundary to see the new event in a fresh snapshot", async () => {
    const fresh = await listOrganizationAuditLog(
      claimsFor(ids.ownerC),
      ids.orgD,
      DEFAULTS,
    );

    expect(fresh.asOf).not.toBe(baselineAsOf);
    expect(fresh.total).toBe(snapshotSeeds.length + 1);
    expect(fresh.entries[0].id).toBe(insertedId);
    expect(fresh.hasNewer).toBe(false);
  });

  it("applies filters inside the snapshot and only reports newer matching events", async () => {
    const suspended = await listOrganizationAuditLog(
      claimsFor(ids.ownerC),
      ids.orgD,
      { ...DEFAULTS, asOf: baselineAsOf, type: "membership.suspended" },
    );
    const expectedSuspended = expectedSnapshotRows().filter(
      (seed) => seed.eventType === "membership.suspended",
    );
    expect(suspended.total).toBe(expectedSuspended.length);
    expect(suspended.entries.map((entry) => entry.id)).toEqual(
      expectedSuspended.map((seed) => seed.id),
    );
    // The inserted row is an invitation event, so it is not newer here.
    expect(suspended.hasNewer).toBe(false);

    const invited = await listOrganizationAuditLog(
      claimsFor(ids.ownerC),
      ids.orgD,
      { ...DEFAULTS, asOf: baselineAsOf, type: "invitation.created" },
    );
    expect(invited.hasNewer).toBe(true);
  });

  it("derives the page count from the bounded total on a page past the end", async () => {
    const pastEnd = await listOrganizationAuditLog(
      claimsFor(ids.ownerC),
      ids.orgD,
      { ...DEFAULTS, asOf: baselineAsOf, page: 3 },
    );

    expect(pastEnd.entries).toEqual([]);
    expect(pastEnd.total).toBe(snapshotSeeds.length);
    expect(pastEnd.page).toBe(3);
    expect(pastEnd.pageCount).toBe(2);
    expect(pastEnd.asOf).toBe(baselineAsOf);
  });

  it("ignores a malformed boundary and starts a fresh snapshot", async () => {
    const page = await listOrganizationAuditLog(
      claimsFor(ids.ownerC),
      ids.orgD,
      { ...DEFAULTS, asOf: "not-a-snapshot" },
    );

    expect(page.asOf).not.toBeNull();
    expect(page.total).toBe(snapshotSeeds.length + 1);
    expect(page.hasNewer).toBe(false);
  });
});

describe("listOrganizationAuditLog relative ranges", () => {
  const windowMs: Record<AuditDateRange, number | null> = {
    "24h": DAY,
    "7d": 7 * DAY,
    "30d": 30 * DAY,
    all: null,
  };

  function expectedEdgeIds(range: AuditDateRange): string[] {
    const window = windowMs[range];
    return sortedIds(
      window === null
        ? rangeEdgeSeeds
        : rangeEdgeSeeds.filter(
            (seed) =>
              new Date(seed.createdAt).getTime() >=
              rangeAnchor.getTime() - window,
          ),
    );
  }

  async function everyPage(
    organizationId: string,
    filters: AuditLogFilters,
  ): Promise<string[]> {
    const seen: string[] = [];
    for (let page = 1; page <= 3; page += 1) {
      const result = await listOrganizationAuditLog(
        claimsFor(ids.ownerC),
        organizationId,
        { ...filters, page },
      );
      seen.push(...result.entries.map((entry) => entry.id));
    }
    return seen;
  }

  it("anchors 24h and 7d to the snapshot boundary, including the exact edge", async () => {
    const first = await listOrganizationAuditLog(
      claimsFor(ids.ownerC),
      ids.orgE,
      { ...DEFAULTS, range: "24h" },
    );
    expect(first.asOf).not.toBeNull();

    const expected24h = expectedEdgeIds("24h");
    expect(first.total).toBe(expected24h.length);
    expect(first.total).toBe(10);
    expect(await everyPage(ids.orgE, { ...DEFAULTS, range: "24h" })).toEqual(
      expected24h,
    );
    expect(expected24h).toContain(seedId(rangeEdgeSeeds, "range-24h-boundary"));
    expect(expected24h).not.toContain(
      seedId(rangeEdgeSeeds, "range-24h-outside"),
    );

    const expected7d = expectedEdgeIds("7d");
    expect(expected7d).toHaveLength(12);
    expect(await everyPage(ids.orgE, { ...DEFAULTS, range: "7d" })).toEqual(
      expected7d,
    );
    expect(expected7d).toContain(seedId(rangeEdgeSeeds, "range-7d-inside"));
    expect(expected7d).not.toContain(
      seedId(rangeEdgeSeeds, "range-7d-outside"),
    );
  });

  it("keeps a range window stable across pages when a new event arrives between them", async () => {
    const owner = claimsFor(ids.ownerC);
    const first = await listOrganizationAuditLog(owner, ids.orgE, {
      ...DEFAULTS,
      range: "24h",
    });
    if (!first.asOf) throw new Error("expected a snapshot boundary");
    const asOf = first.asOf;
    const filters: AuditLogFilters = { ...DEFAULTS, range: "24h", asOf };

    const pageOne = await listOrganizationAuditLog(owner, ids.orgE, {
      ...filters,
      page: 1,
    });
    const pageTwo = await listOrganizationAuditLog(owner, ids.orgE, {
      ...filters,
      page: 2,
    });
    const before = [...pageOne.entries, ...pageTwo.entries].map(
      (entry) => entry.id,
    );
    expect(pageOne.hasNewer).toBe(false);
    expect(pageTwo.hasNewer).toBe(false);
    expect(pageTwo.entries.map((entry) => entry.id)).toContain(
      seedId(rangeEdgeSeeds, "range-24h-boundary"),
    );

    const insertedId = run.uuid();
    await seedAudit({
      id: insertedId,
      organizationId: ids.orgE,
      eventType: "invitation.created",
      entityType: "invitation",
      actorUserId: ids.ownerC,
      payload: { email: "between-pages@example.test", role: "agent" },
      createdAt: at(0),
    });

    const againOne = await listOrganizationAuditLog(owner, ids.orgE, {
      ...filters,
      page: 1,
    });
    const againTwo = await listOrganizationAuditLog(owner, ids.orgE, {
      ...filters,
      page: 2,
    });
    const after = [...againOne.entries, ...againTwo.entries].map(
      (entry) => entry.id,
    );

    expect(after).toEqual(before);
    expect(new Set(after).size).toBe(after.length);
    expect(after).not.toContain(insertedId);
    expect(againOne.total).toBe(before.length);
    expect(againTwo.total).toBe(before.length);
    expect(againOne.hasNewer).toBe(true);
    expect(againTwo.hasNewer).toBe(true);

    const otherType = await listOrganizationAuditLog(owner, ids.orgE, {
      ...filters,
      type: "membership.suspended",
    });
    expect(otherType.hasNewer).toBe(false);
  });

  it("measures a relative range from an old snapshot, not request time", async () => {
    const owner = claimsFor(ids.ownerC);
    const expected = [
      seedId(oldAnchorSeeds, "old-anchor-newest"),
      seedId(oldAnchorSeeds, "old-anchor-inside"),
    ];

    const first = await listOrganizationAuditLog(owner, ids.orgF, {
      ...DEFAULTS,
      range: "24h",
    });
    if (!first.asOf) throw new Error("expected a snapshot boundary");
    expect(first.total).toBe(2);
    expect(first.entries.map((entry) => entry.id)).toEqual(expected);
    expect(expected).toContain(seedId(oldAnchorSeeds, "old-anchor-inside"));
    expect(expected).not.toContain(
      seedId(oldAnchorSeeds, "old-anchor-outside"),
    );

    const pinned = await listOrganizationAuditLog(owner, ids.orgF, {
      ...DEFAULTS,
      range: "24h",
      asOf: first.asOf,
    });
    expect(pinned.entries.map((entry) => entry.id)).toEqual(expected);
  });
});
