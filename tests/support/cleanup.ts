import type { SupabaseClient } from "@supabase/supabase-js";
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

// Read-only inventory of the delete-spec tables, in deletion order, for parity
// checks against TRACKED_TABLES and the live schema.
export const DELETE_SPEC_TABLES: readonly TrackedTable[] = Object.freeze(
  DELETES.map((spec) => spec.table),
);

// The storage objects a run owns are found through its attachment rows before
// those rows are deleted, so their quota can never leak silently.
export async function findRunAttachmentPaths(
  db: pg.Client,
  owned: RunOwnedIds,
): Promise<string[]> {
  const organizationIds = [...owned.organizationIds];
  const attachmentIds = [...(owned.trackedIds?.message_attachments ?? [])];
  if (organizationIds.length === 0 && attachmentIds.length === 0) {
    return [];
  }

  const result = await db.query<{ storage_path: string }>(
    `select distinct storage_path
       from public.message_attachments
      where organization_id = any($1::uuid[])
         or id = any($2::uuid[])`,
    [organizationIds, attachmentIds],
  );
  return result.rows
    .map((row) => row.storage_path)
    .filter(
      (path): path is string => typeof path === "string" && path.length > 0,
    );
}

// The avatar objects a run owns live on the run's profiles; read them before
// those rows are deleted so the storage objects can never leak silently.
export async function findRunAvatarPaths(
  db: pg.Client,
  owned: RunOwnedIds,
): Promise<string[]> {
  const userIds = [...owned.userIds];
  if (userIds.length === 0) {
    return [];
  }

  const result = await db.query<{ avatar_path: string | null }>(
    `select distinct avatar_path
       from public.profiles
      where id = any($1::uuid[])
        and avatar_path is not null`,
    [userIds],
  );
  return result.rows
    .map((row) => row.avatar_path)
    .filter(
      (path): path is string => typeof path === "string" && path.length > 0,
    );
}

function isNotFoundStorageError(error: unknown): boolean {
  if (typeof error !== "object" || error === null) {
    return false;
  }
  const candidate = error as {
    status?: unknown;
    statusCode?: unknown;
    code?: unknown;
    message?: unknown;
  };
  if (candidate.status === 404 || candidate.statusCode === 404) {
    return true;
  }
  if (
    candidate.code === 404 ||
    candidate.code === "404" ||
    candidate.code === "NoSuchKey" ||
    candidate.code === "not_found"
  ) {
    return true;
  }
  return (
    typeof candidate.message === "string" &&
    /not.?found|no such object/i.test(candidate.message)
  );
}

// Deletes the run's avatar objects through the local admin client. A missing
// object counts as deleted; a real storage error propagates.
export async function deleteRunAvatarObjects(
  admin: SupabaseClient,
  paths: readonly string[],
) {
  const unique = [...new Set(paths)].filter((path) => path.length > 0);
  for (let index = 0; index < unique.length; index += 100) {
    const batch = unique.slice(index, index + 100);
    const { error } = await admin.storage.from("avatars").remove(batch);
    if (!error) {
      continue;
    }
    if (!isNotFoundStorageError(error)) {
      throw new Error(`Could not delete avatar objects: ${error.message}`);
    }
    for (const path of batch) {
      const { error: pathError } = await admin.storage
        .from("avatars")
        .remove([path]);
      if (pathError && !isNotFoundStorageError(pathError)) {
        throw new Error(
          `Could not delete avatar object ${path}: ${pathError.message}`,
        );
      }
    }
  }
}

// Deletes the run's attachment objects through the local admin client. A
// missing object counts as deleted; a real storage error propagates so a test
// cleanup fails visibly instead of leaking quota.
export async function deleteRunAttachmentObjects(
  admin: SupabaseClient,
  paths: readonly string[],
) {
  const unique = [...new Set(paths)];
  // The storage API removes a whole batch in one request; one request per
  // object was the dominant cost for attachment-heavy runs.
  for (let index = 0; index < unique.length; index += 100) {
    const batch = unique.slice(index, index + 100);
    const { error } = await admin.storage.from("attachments").remove(batch);
    if (!error) {
      continue;
    }
    if (!isNotFoundStorageError(error)) {
      throw new Error(`Could not delete attachment objects: ${error.message}`);
    }
    // Retry individually so one already-deleted object cannot mask a real
    // error in the rest of the batch.
    for (const path of batch) {
      const { error: pathError } = await admin.storage
        .from("attachments")
        .remove([path]);
      if (pathError && !isNotFoundStorageError(pathError)) {
        throw new Error(
          `Could not delete attachment object ${path}: ${pathError.message}`,
        );
      }
    }
  }
}

function deleteStatement(spec: DeleteSpec): string {
  const conditions = spec.clauses.map(
    (clause, index) =>
      `${clause.column} = any($${index + 1}::${clause.cast}[])`,
  );
  return `delete from public.${spec.table} where ${conditions.join(" or ")}`;
}

// Deletes every row a run owns, in FK order. audit_events is append-only, so
// the whole delete runs in one transaction with `session_replication_role =
// replica`: that disables the append-only trigger without catalogue DDL, and
// is scoped to this transaction and the run's own ids. Replica mode also
// disables FK check triggers, so the child-before-parent order in DELETES is
// what keeps referential integrity intact (no parent is removed while a child
// of another run could reference it; the delete clauses are run-scoped).
export async function deleteRunOwnedRows(db: pg.Client, owned: RunOwnedIds) {
  const organizationIds = [...owned.organizationIds];
  const userIds = [...owned.userIds];
  const trackedIds = owned.trackedIds;

  await db.query("begin");
  try {
    await db.query("set local session_replication_role = replica");

    // Sequential on purpose: a failure stops later deletes.
    for (const spec of DELETES) {
      const values = spec.clauses.map((clause) =>
        clause.source === "tracked"
          ? idsFor(trackedIds, spec.table)
          : clause.source === "organizations"
            ? organizationIds
            : userIds,
      );

      // An empty id list matches nothing; skipping it avoids a round trip for
      // every table a run never touched.
      if (!values.some((value) => value.length > 0)) {
        continue;
      }

      await db.query(deleteStatement(spec), values);
    }

    // The private limiter table is not a tracked public table. Its counters
    // are deleted by the run's user ids after the public rows, so a rerun
    // starts with an empty window for these users.
    if (userIds.length > 0) {
      await db.query(
        "delete from private.rate_limit_counters where user_id = any($1::uuid[])",
        [userIds],
      );
    }

    // Replica mode skips the counter's ON DELETE CASCADE, so its per-run rows
    // are removed explicitly by organisation id.
    if (organizationIds.length > 0) {
      await db.query(
        "delete from private.ticket_revisions where organization_id = any($1::uuid[])",
        [organizationIds],
      );
    }

    await db.query("commit");
  } catch (error) {
    await db.query("rollback").catch(() => undefined);
    throw error;
  }
}
