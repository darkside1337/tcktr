// Local login role bootstrap shared by `db:reset`.
//
// The role is cluster-wide, not database schema, so it lives outside Drizzle
// migrations. But reviewed SQL migrations may grant or revoke on it (they are
// SQL-only objects), and a fresh CI cluster has no role when `db:reset` runs
// `drizzle-kit migrate`. Creating the placeholder first keeps migration history
// from depending on an `IF EXISTS` guard.
export type Queryable = {
  query: (
    text: string,
    values?: unknown[],
  ) => Promise<{ rowCount: number | null }>;
};

export const LOGIN_ROLE = "tcktr_login";

export async function ensureLoginRole(
  client: Queryable,
): Promise<"created" | "existing"> {
  const existing = await client.query(
    "select 1 from pg_roles where rolname = $1",
    [LOGIN_ROLE],
  );
  if ((existing.rowCount ?? 0) > 0) {
    // Never ALTER here: only `db:env` owns the password, LOGIN attribute and
    // tcktr_app membership, and on a non-superuser local postgres
    // `alter role ... nosuperuser` fails with 42501.
    return "existing";
  }

  await client.query(`create role ${LOGIN_ROLE} nologin noinherit`);
  return "created";
}
