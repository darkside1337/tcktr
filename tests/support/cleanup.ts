import type pg from "pg";

// The tables a run can own, in the order they must be deleted: children before
// the organizations and profiles they reference.
export const TRACKED_TABLES = [
  "notifications",
  "audit_events",
  "message_attachments",
  "messages",
  "tickets",
  "invitations",
  "memberships",
  "organization_slugs",
  "organizations",
  "profiles",
] as const;

export type TrackedTable = (typeof TRACKED_TABLES)[number];

export type TrackedIds = Partial<Record<TrackedTable, readonly string[]>>;

export type RunOwnedIds = {
  organizationIds: readonly string[];
  userIds: readonly string[];
  trackedIds?: TrackedIds;
};

// Organizations belong to a run either because their slug starts with the
// run's prefix or because one of the run's users is a member. Both are needed:
// a crashed worker can leave the organization after the slug or user is gone.
export async function findRunOrganizationIds(
  db: pg.Client,
  runId: string,
  userIds: readonly string[],
): Promise<string[]> {
  const ids = new Set<string>();

  const bySlug = await db.query<{ organization_id: string }>(
    "select organization_id from public.organization_slugs where slug like $1",
    [`e2e-${runId}-%`],
  );
  for (const row of bySlug.rows) {
    ids.add(row.organization_id);
  }

  if (userIds.length > 0) {
    const byMember = await db.query<{ organization_id: string }>(
      "select distinct organization_id from public.memberships where user_id = any($1::uuid[])",
      [userIds],
    );
    for (const row of byMember.rows) {
      ids.add(row.organization_id);
    }
  }

  return [...ids];
}

function idsFor(trackedIds: TrackedIds | undefined, table: TrackedTable) {
  return [...(trackedIds?.[table] ?? [])];
}

// Where a delete clause gets its id list from: the run's tracked ids for the
// table, its organizations, or its users.
type DeleteSource = "tracked" | "organizations" | "users";

type DeleteClause = {
  column: string;
  cast: "uuid" | "text";
  source: DeleteSource;
};

type DeleteSpec = {
  table: TrackedTable;
  clauses: readonly DeleteClause[];
  // audit_events is append-only, so its trigger is suspended around the delete.
  trigger?: string;
};

// FK order: children before the organizations and profiles they reference.
const DELETES: readonly DeleteSpec[] = [
  {
    table: "notifications",
    clauses: [
      { column: "id", cast: "uuid", source: "tracked" },
      { column: "organization_id", cast: "uuid", source: "organizations" },
      { column: "recipient_user_id", cast: "uuid", source: "users" },
    ],
  },
  {
    table: "audit_events",
    trigger: "audit_events_append_only",
    clauses: [
      { column: "id", cast: "uuid", source: "tracked" },
      { column: "organization_id", cast: "uuid", source: "organizations" },
      { column: "actor_user_id", cast: "uuid", source: "users" },
    ],
  },
  {
    table: "message_attachments",
    clauses: [
      { column: "id", cast: "uuid", source: "tracked" },
      { column: "organization_id", cast: "uuid", source: "organizations" },
      { column: "uploaded_by", cast: "uuid", source: "users" },
    ],
  },
  {
    table: "messages",
    clauses: [
      { column: "id", cast: "uuid", source: "tracked" },
      { column: "organization_id", cast: "uuid", source: "organizations" },
      { column: "author_user_id", cast: "uuid", source: "users" },
    ],
  },
  {
    table: "tickets",
    clauses: [
      { column: "id", cast: "uuid", source: "tracked" },
      { column: "organization_id", cast: "uuid", source: "organizations" },
      { column: "customer_user_id", cast: "uuid", source: "users" },
      { column: "assignee_user_id", cast: "uuid", source: "users" },
    ],
  },
  {
    table: "invitations",
    clauses: [
      { column: "id", cast: "uuid", source: "tracked" },
      { column: "organization_id", cast: "uuid", source: "organizations" },
      { column: "invited_by", cast: "uuid", source: "users" },
    ],
  },
  {
    table: "memberships",
    clauses: [
      { column: "id", cast: "uuid", source: "tracked" },
      { column: "organization_id", cast: "uuid", source: "organizations" },
      { column: "user_id", cast: "uuid", source: "users" },
    ],
  },
  {
    table: "organization_slugs",
    clauses: [
      { column: "slug", cast: "text", source: "tracked" },
      { column: "organization_id", cast: "uuid", source: "organizations" },
    ],
  },
  {
    table: "organizations",
    clauses: [{ column: "id", cast: "uuid", source: "organizations" }],
  },
  {
    table: "profiles",
    clauses: [{ column: "id", cast: "uuid", source: "users" }],
  },
];

function deleteStatement(spec: DeleteSpec): string {
  const conditions = spec.clauses.map(
    (clause, index) =>
      `${clause.column} = any($${index + 1}::${clause.cast}[])`,
  );
  return `delete from public.${spec.table} where ${conditions.join(" or ")}`;
}

// Deletes every row a run owns, in FK order. audit_events is append-only, so
// its trigger is suspended for the delete and always restored afterwards.
export async function deleteRunOwnedRows(db: pg.Client, owned: RunOwnedIds) {
  const organizationIds = [...owned.organizationIds];
  const userIds = [...owned.userIds];
  const trackedIds = owned.trackedIds;

  // Sequential on purpose: a failure stops later deletes.
  for (const spec of DELETES) {
    const values = spec.clauses.map((clause) =>
      clause.source === "tracked"
        ? idsFor(trackedIds, spec.table)
        : clause.source === "organizations"
          ? organizationIds
          : userIds,
    );

    if (spec.trigger === undefined) {
      await db.query(deleteStatement(spec), values);
      continue;
    }

    if (!values.some((value) => value.length > 0)) {
      continue;
    }

    await db.query(
      `alter table public.${spec.table} disable trigger ${spec.trigger}`,
    );
    try {
      await db.query(deleteStatement(spec), values);
    } finally {
      await db.query(
        `alter table public.${spec.table} enable trigger ${spec.trigger}`,
      );
    }
  }

  // The private limiter table is not a tracked public table. Its counters are
  // deleted by the run's user ids after the public rows, so a rerun starts with
  // an empty window for these users.
  if (userIds.length > 0) {
    await db.query(
      "delete from private.rate_limit_counters where user_id = any($1::uuid[])",
      [userIds],
    );
  }
}
