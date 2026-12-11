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

// Deletes every row a run owns, in FK order. audit_events is append-only, so
// its trigger is suspended for the delete and always restored afterwards.
export async function deleteRunOwnedRows(db: pg.Client, owned: RunOwnedIds) {
  const organizationIds = [...owned.organizationIds];
  const userIds = [...owned.userIds];
  const trackedIds = owned.trackedIds;

  await db.query(
    `delete from public.notifications
      where id = any($1::uuid[])
         or organization_id = any($2::uuid[])
         or recipient_user_id = any($3::uuid[])`,
    [idsFor(trackedIds, "notifications"), organizationIds, userIds],
  );

  const auditIds = idsFor(trackedIds, "audit_events");
  if (auditIds.length > 0 || organizationIds.length > 0 || userIds.length > 0) {
    await db.query(
      "alter table public.audit_events disable trigger audit_events_append_only",
    );
    try {
      await db.query(
        `delete from public.audit_events
          where id = any($1::uuid[])
             or organization_id = any($2::uuid[])
             or actor_user_id = any($3::uuid[])`,
        [auditIds, organizationIds, userIds],
      );
    } finally {
      await db.query(
        "alter table public.audit_events enable trigger audit_events_append_only",
      );
    }
  }

  await db.query(
    `delete from public.message_attachments
      where id = any($1::uuid[])
         or organization_id = any($2::uuid[])
         or uploaded_by = any($3::uuid[])`,
    [idsFor(trackedIds, "message_attachments"), organizationIds, userIds],
  );

  await db.query(
    `delete from public.messages
      where id = any($1::uuid[])
         or organization_id = any($2::uuid[])
         or author_user_id = any($3::uuid[])`,
    [idsFor(trackedIds, "messages"), organizationIds, userIds],
  );

  await db.query(
    `delete from public.tickets
      where id = any($1::uuid[])
         or organization_id = any($2::uuid[])
         or customer_user_id = any($3::uuid[])
         or assignee_user_id = any($3::uuid[])`,
    [idsFor(trackedIds, "tickets"), organizationIds, userIds],
  );

  await db.query(
    `delete from public.invitations
      where id = any($1::uuid[])
         or organization_id = any($2::uuid[])
         or invited_by = any($3::uuid[])`,
    [idsFor(trackedIds, "invitations"), organizationIds, userIds],
  );

  await db.query(
    `delete from public.memberships
      where id = any($1::uuid[])
         or organization_id = any($2::uuid[])
         or user_id = any($3::uuid[])`,
    [idsFor(trackedIds, "memberships"), organizationIds, userIds],
  );

  await db.query(
    `delete from public.organization_slugs
      where slug = any($1::text[])
         or organization_id = any($2::uuid[])`,
    [idsFor(trackedIds, "organization_slugs"), organizationIds],
  );

  await db.query(
    "delete from public.organizations where id = any($1::uuid[])",
    [organizationIds],
  );

  await db.query("delete from public.profiles where id = any($1::uuid[])", [
    userIds,
  ]);
}
