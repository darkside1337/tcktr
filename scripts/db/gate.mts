import { createHash } from "node:crypto";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import pg from "pg";

import { assertLocalValue } from "../../lib/db/local-url.ts";

// SPEC §18 drift gate. Three parts:
//   1. generated coverage over every public table + the explicit grant allowlist,
//   2. explicit assertions for roles, grants, definer helpers and indexes,
//   3. a normalized sorted snapshot of policies, functions, grants and triggers.
// `--write-snapshot` is deliberate: a snapshot change is reviewed with the
// migration, never auto-accepted by a normal gate run.
const LOCAL_DIRECT_URL =
  "postgresql://postgres:postgres@127.0.0.1:54322/postgres";
const SNAPSHOT_PATH = "scripts/db/gate-snapshot.json";

if (existsSync(".env.test")) {
  process.loadEnvFile(".env.test");
}

const connectionString = process.env.DIRECT_DATABASE_URL ?? LOCAL_DIRECT_URL;
assertLocalValue("DIRECT_DATABASE_URL", connectionString);
const selftest = process.argv.includes("--selftest");
const writeSnapshot = process.argv.includes("--write-snapshot");

const expectedTables = [
  "audit_events",
  "invitations",
  "memberships",
  "message_attachments",
  "messages",
  "notifications",
  "organization_slugs",
  "organizations",
  "profiles",
  "tickets",
];

const expectedTablePrivileges: Record<string, string[]> = {
  profiles: ["SELECT", "UPDATE"],
  organizations: ["SELECT"],
  organization_slugs: ["SELECT"],
  memberships: ["SELECT"],
  invitations: ["INSERT", "SELECT", "UPDATE"],
  tickets: ["SELECT"],
  messages: ["INSERT", "SELECT"],
  message_attachments: ["INSERT", "SELECT", "UPDATE"],
  audit_events: ["INSERT", "SELECT"],
  notifications: ["SELECT", "UPDATE"],
};

const expectedPolicies = [
  "audit_events_insert",
  "audit_events_select",
  "invitations_insert",
  "invitations_select",
  "invitations_update",
  "memberships_select",
  "memberships_update",
  "message_attachments_insert",
  "message_attachments_select",
  "message_attachments_update",
  "messages_insert",
  "messages_select",
  "notifications_select",
  "notifications_select_authenticated",
  "notifications_update",
  "organization_slugs_select",
  "organizations_select",
  "organizations_update",
  "profiles_select",
  "profiles_update",
  "tickets_insert",
  "tickets_select",
  "tickets_update",
];

// SPEC §8.9 mandates one SELECT policy for authenticated on notifications; it
// is the only policy allowed to target a role other than tcktr_app.
const policyRoleExceptions: Record<string, string> = {
  notifications_select_authenticated: "{authenticated}",
};

const expectedFunctions = [
  "accept_invitation",
  "assign_ticket_number",
  "attachment_orphan_paths",
  "can_access_attachment",
  "can_read_notification",
  "can_upload_attachment",
  "can_view_ticket",
  "consume_rate_limit",
  "create_organization",
  "current_user_id",
  "enforce_attachment_lifecycle",
  "enforce_ticket_change_audit",
  "enforce_ticket_membership_roles",
  "enforce_ticket_status_transitions",
  "enqueue_notifications",
  "ensure_profile",
  "expire_pending_attachments",
  "is_active_admin_or_owner",
  "is_active_customer",
  "is_active_staff",
  "my_active_admin_or_owner_org_ids",
  "my_active_customer_org_ids",
  "my_active_staff_org_ids",
  "my_customer_ticket_ids",
  "preview_invitation",
  "protect_organization_next_ticket_number",
  "protect_organization_storage_used_bytes",
  "protect_single_owner",
  "reclaim_expired_attachment",
  "record_organization_slug",
  "reject_audit_mutation",
  "release_expired_attachment_claim",
  "set_updated_at",
  "user_can_view_ticket",
];

const expectedTriggers = [
  "audit_events_append_only",
  "memberships_protect_single_owner",
  "memberships_set_updated_at",
  "message_attachments_enforce_lifecycle",
  "organizations_protect_next_ticket_number",
  "organizations_protect_storage_used_bytes",
  "organizations_record_slug",
  "organizations_set_updated_at",
  "profiles_set_updated_at",
  "tickets_assign_number",
  "tickets_enforce_membership_roles",
  "tickets_enforce_status_transitions",
  "tickets_require_change_audit",
  "tickets_set_updated_at",
];

const expectedPrivateTables = ["rate_limit_counters"];
const privateCounterRoles = [
  "PUBLIC",
  "anon",
  "authenticated",
  "service_role",
  "tcktr_login",
  "tcktr_app",
];

const expectedIndexes = [
  "audit_events_organization_id_created_at_idx",
  "audit_events_organization_id_entity_idx",
  "audit_events_organization_id_ticket_id_idx",
  "audit_events_pkey",
  "invitations_one_pending_per_email_idx",
  "invitations_organization_id_idx",
  "invitations_pkey",
  "invitations_token_hash_key",
  "memberships_one_active_owner_idx",
  "memberships_organization_id_id_key",
  "memberships_organization_id_user_id_key",
  "memberships_pkey",
  "memberships_user_id_idx",
  "message_attachments_organization_id_message_id_idx",
  "message_attachments_pkey",
  "message_attachments_reap_idx",
  "message_attachments_status_idx",
  "message_attachments_storage_path_key",
  "messages_idempotency_idx",
  "messages_organization_id_id_key",
  "messages_organization_id_ticket_id_created_at_id_idx",
  "messages_organization_id_ticket_id_created_at_idx",
  "messages_pkey",
  "notifications_organization_id_ticket_id_idx",
  "notifications_pkey",
  "notifications_recipient_user_id_created_at_idx",
  "notifications_recipient_user_id_unread_idx",
  "organization_slugs_organization_id_idx",
  "organization_slugs_pkey",
  "organizations_pkey",
  "organizations_slug_key",
  "profiles_pkey",
  "tickets_idempotency_idx",
  "tickets_organization_id_assignee_user_id_idx",
  "tickets_organization_id_customer_user_id_idx",
  "tickets_organization_id_id_key",
  "tickets_organization_id_number_key",
  "tickets_organization_id_priority_idx",
  "tickets_organization_id_status_idx",
  "tickets_organization_id_updated_at_idx",
  "tickets_pkey",
];

const deniedRoles = [
  "anon",
  "authenticated",
  "service_role",
  "tcktr_login",
  "PUBLIC",
];
const allowedAuthenticatedRoutines = [
  { schema: "private", name: "can_access_attachment" },
  { schema: "private", name: "can_read_notification" },
  { schema: "private", name: "can_upload_attachment" },
];
const allowedAuthenticatedRoutineKeys = new Set(
  allowedAuthenticatedRoutines.map((entry) => `${entry.schema}.${entry.name}`),
);
// Internal-only helpers are never granted to an API role. They are exempt from
// the no-user-id invariant (SPEC §6.5 scopes it to routines granted to
// authenticated/anon) and from the tcktr_app EXECUTE assertion, and the checks
// below assert they stay ungranted instead.
const internalOnlyRoutines = new Set(["private.user_can_view_ticket"]);
const expectedStorageMimeTypes = [
  "image/png",
  "image/jpeg",
  "image/webp",
  "image/gif",
  "application/pdf",
  "text/plain",
  "text/csv",
  "text/markdown",
];
const expectedStoragePolicies = [
  {
    name: "storage_attachments_insert",
    permissive: "PERMISSIVE",
    roles: "{authenticated}",
    cmd: "INSERT",
    using: null,
    check:
      "((bucket_id = 'attachments'::text) AND private.can_upload_attachment(name, CASE WHEN ((metadata ->> 'size'::text) ~ '^[0-9]+$'::text) THEN ((metadata ->> 'size'::text))::bigint ELSE NULL::bigint END, (metadata ->> 'mimetype'::text)))",
  },
  {
    name: "storage_attachments_select",
    permissive: "PERMISSIVE",
    roles: "{authenticated}",
    cmd: "SELECT",
    using:
      "((bucket_id = 'attachments'::text) AND private.can_access_attachment(name))",
    check: null,
  },
];
// SPEC §13: one realtime.messages SELECT policy, scoped to the caller's own
// notification topic. Exact inventory: a widened qual, an extra policy or a
// dropped policy all fail.
const expectedRealtimePolicies = [
  {
    name: "realtime_messages_select_authenticated",
    permissive: "PERMISSIVE",
    roles: "{authenticated}",
    cmd: "SELECT",
    using:
      "((extension = 'broadcast'::text) AND starts_with(topic, (('notifications-'::text || (( SELECT auth.uid() AS uid))::text) || '-'::text)))",
    check: null,
  },
];
const relevantGrantees = new Set([
  "tcktr_app",
  "anon",
  "authenticated",
  "service_role",
  "tcktr_login",
  "PUBLIC",
]);
const knownTableGrantees = new Set(["postgres", "supabase_admin", "tcktr_app"]);
const knownRoutineGrantees = new Set([
  "postgres",
  "supabase_admin",
  "tcktr_app",
]);

function normalize(value: string | null) {
  return value == null ? null : value.replace(/\s+/g, " ").trim();
}

function normalizePolicy(policy: {
  name: string;
  permissive: string;
  roles: string;
  cmd: string;
  qual: string | null;
  with_check: string | null;
}) {
  return {
    name: policy.name,
    permissive: policy.permissive,
    roles: policy.roles,
    cmd: policy.cmd,
    using: normalize(policy.qual),
    check: normalize(policy.with_check),
  };
}

function sorted(values: unknown[]) {
  return values.map((value) => JSON.stringify(value)).sort();
}

async function collect(client: pg.Client) {
  const tables = (
    await client.query(`
      select c.relname as name,
             c.relrowsecurity as rls,
             c.relforcerowsecurity as force_rls,
             c.relowner::regrole::text as owner
      from pg_class c
      join pg_namespace n on n.oid = c.relnamespace
      where n.nspname = 'public' and c.relkind in ('r', 'p')
      order by 1
    `)
  ).rows;

  const roles = (
    await client.query(`
      select rolname as name, rolcanlogin as can_login, rolinherit as inherit,
             rolbypassrls as bypass_rls, rolsuper as super
      from pg_roles
      where rolname in ('tcktr_app', 'tcktr_login')
      order by 1
    `)
  ).rows;

  const roleMemberships = (
    await client.query(`
      select r.rolname as role, u.rolname as member,
             m.inherit_option as inherit, m.set_option as "set"
      from pg_auth_members m
      join pg_roles r on r.oid = m.roleid
      join pg_roles u on u.oid = m.member
      where r.rolname in ('tcktr_app', 'tcktr_login')
         or u.rolname in ('tcktr_app', 'tcktr_login')
      order by 1, 2
    `)
  ).rows;

  const policies = (
    await client.query(`
      select tablename as table, policyname as name, permissive,
             roles::text as roles, cmd,
             qual, with_check
      from pg_policies
      where schemaname = 'public'
      order by 1, 2
    `)
  ).rows;

  const functions = (
    await client.query(`
      select n.nspname as schema,
             p.proname as name,
             pg_get_function_identity_arguments(p.oid) as args,
             pg_get_function_result(p.oid) as result,
             p.prosecdef as security_definer,
             p.provolatile as volatility,
             p.proconfig as config,
             p.prosrc as source,
             p.proowner::regrole::text as owner
      from pg_proc p
      join pg_namespace n on n.oid = p.pronamespace
      where n.nspname = 'private'
      order by 2, 3
    `)
  ).rows;

  const triggers = (
    await client.query(`
      select t.tgname as name,
             c.relname as table,
             p.proname as function,
             t.tgenabled as enabled,
             pg_get_triggerdef(t.oid, true) as definition
      from pg_trigger t
      join pg_class c on c.oid = t.tgrelid
      join pg_namespace n on n.oid = c.relnamespace
      join pg_proc p on p.oid = t.tgfoid
      where n.nspname = 'public' and not t.tgisinternal
      order by 1
    `)
  ).rows;

  const tableGrants = (
    await client.query(`
      select grantee, table_name as table, privilege_type as privilege
      from information_schema.role_table_grants
      where table_schema = 'public'
      order by 1, 2, 3
    `)
  ).rows;

  const columnGrants = (
    await client.query(`
      select c.relname as table,
             a.attname as column,
             coalesce(g.rolname, 'PUBLIC') as grantee,
             x.privilege_type as privilege
      from pg_attribute a
      join pg_class c on c.oid = a.attrelid
      join pg_namespace n on n.oid = c.relnamespace
      cross join lateral aclexplode(a.attacl) x
      left join pg_roles g on g.oid = x.grantee
      where n.nspname = 'public'
        and a.attacl is not null
        and a.attnum > 0
        and not a.attisdropped
      order by 1, 2, 3, 4
    `)
  ).rows;

  const routineGrants = (
    await client.query(`
      select grantee, routine_schema as schema, routine_name as name, privilege_type as privilege
      from information_schema.routine_privileges
      where routine_schema in ('public', 'private')
      order by 1, 2, 3, 4
    `)
  ).rows;

  const schemaPrivileges = (
    await client.query(`
      select r.rolname as role, n.nspname as schema,
             has_schema_privilege(r.rolname, n.nspname, 'USAGE') as usage,
             has_schema_privilege(r.rolname, n.nspname, 'CREATE') as create
      from pg_roles r
      cross join (values ('public'), ('private')) as n(nspname)
      where r.rolname in ('tcktr_app', 'tcktr_login', 'anon', 'authenticated', 'service_role')
      order by 1, 2
    `)
  ).rows;

  const indexes = (
    await client.query(`
      select indexname as name
      from pg_indexes
      where schemaname = 'public'
      order by 1
    `)
  ).rows.map((row) => row.name);

  const privateTables = (
    await client.query(`
      select c.relname as name,
             c.relrowsecurity as rls,
             c.relforcerowsecurity as force_rls,
             c.relowner::regrole::text as owner
      from pg_class c
      join pg_namespace n on n.oid = c.relnamespace
      where n.nspname = 'private' and c.relkind in ('r', 'p')
      order by 1
    `)
  ).rows;

  const privatePolicies = (
    await client.query(`
      select schemaname as schema, tablename as table, policyname as name,
             permissive, roles::text as roles, cmd, qual, with_check
      from pg_policies
      where schemaname = 'private'
      order by 1, 2
    `)
  ).rows;

  const privateTableGrants = (
    await client.query(`
      select grantee, table_name as table, privilege_type as privilege
      from information_schema.role_table_grants
      where table_schema = 'private'
      order by 1, 2, 3
    `)
  ).rows;

  const privatePrimaryKeys = (
    await client.query(`
      select c.relname as table,
             con.conname as name,
             pg_get_constraintdef(con.oid) as definition
      from pg_constraint con
      join pg_class c on c.oid = con.conrelid
      join pg_namespace n on n.oid = c.relnamespace
      where n.nspname = 'private' and con.contype = 'p'
      order by 1
    `)
  ).rows;

  const storageBucket = (
    await client.query(`
      select id, name, public, file_size_limit::text as file_size_limit,
             allowed_mime_types
      from storage.buckets
      where id = 'attachments'
    `)
  ).rows;

  const storagePolicies = (
    await client.query(`
      select policyname as name, permissive, roles::text as roles, cmd,
             qual, with_check
      from pg_policies
      where schemaname = 'storage' and tablename = 'objects'
      order by 1
    `)
  ).rows;

  const realtimePolicies = (
    await client.query(`
      select policyname as name, permissive, roles::text as roles, cmd,
             qual, with_check
      from pg_policies
      where schemaname = 'realtime' and tablename = 'messages'
      order by 1
    `)
  ).rows;

  return {
    tables,
    roles,
    roleMemberships,
    policies,
    functions,
    triggers,
    tableGrants,
    columnGrants,
    routineGrants,
    schemaPrivileges,
    indexes,
    privateTables,
    privatePolicies,
    privateTableGrants,
    privatePrimaryKeys,
    storageBucket,
    storagePolicies,
    realtimePolicies,
  };
}

function assertChecks(
  data: Awaited<ReturnType<typeof collect>>,
  failures: string[],
  { skipSnapshot = false }: { skipSnapshot?: boolean } = {},
) {
  const {
    tables,
    roles,
    roleMemberships,
    policies,
    functions,
    triggers,
    privateTables,
    privatePolicies,
    privateTableGrants,
    privatePrimaryKeys,
  } = data;

  // 1. Generated coverage over every public table.
  const tableNames = tables.map((table) => table.name);
  if (JSON.stringify(tableNames) !== JSON.stringify(expectedTables)) {
    failures.push(
      `coverage: public tables are [${tableNames.join(", ")}], expected [${expectedTables.join(", ")}]`,
    );
  }
  for (const table of tables) {
    if (!table.rls) {
      failures.push(
        `coverage: public.${table.name} does not have row level security enabled`,
      );
    }
    if (!table.force_rls) {
      failures.push(
        `coverage: public.${table.name} does not have FORCE row level security`,
      );
    }
    if (table.owner === "tcktr_app" || table.owner === "tcktr_login") {
      failures.push(
        `coverage: public.${table.name} must not be owned by ${table.owner}`,
      );
    }
  }

  // 2. Explicit assertions: roles.
  const app = roles.find((role) => role.name === "tcktr_app");
  const login = roles.find((role) => role.name === "tcktr_login");
  if (!app) {
    failures.push("roles: tcktr_app is missing");
  } else {
    if (app.can_login) failures.push("roles: tcktr_app must be NOLOGIN");
    if (app.inherit) failures.push("roles: tcktr_app must be NOINHERIT");
    if (app.bypass_rls)
      failures.push("roles: tcktr_app must not have BYPASSRLS");
    if (app.super) failures.push("roles: tcktr_app must not be SUPERUSER");
  }
  if (!login) {
    failures.push("roles: tcktr_login is missing (run `pnpm db:env`)");
  } else {
    if (!login.can_login) failures.push("roles: tcktr_login must be LOGIN");
    if (login.inherit) failures.push("roles: tcktr_login must be NOINHERIT");
    if (login.bypass_rls)
      failures.push("roles: tcktr_login must not have BYPASSRLS");
    if (login.super) failures.push("roles: tcktr_login must not be SUPERUSER");
  }

  const grant = roleMemberships.find(
    (membership) =>
      membership.role === "tcktr_app" && membership.member === "tcktr_login",
  );
  if (!grant) {
    failures.push("roles: tcktr_app is not granted to tcktr_login");
  } else {
    if (grant.inherit)
      failures.push("roles: tcktr_app must not be inherited by tcktr_login");
    if (!grant.set)
      failures.push("roles: tcktr_login must be able to SET ROLE tcktr_app");
  }

  // 2. Explicit assertions: table grants.
  const appPrivileges: Record<string, string[]> = {};
  for (const row of data.tableGrants) {
    if (row.grantee !== "tcktr_app") continue;
    appPrivileges[row.table] ??= [];
    appPrivileges[row.table].push(row.privilege);
  }
  for (const table of expectedTables) {
    const actual = (appPrivileges[table] ?? []).slice().sort();
    const expected = (expectedTablePrivileges[table] ?? []).slice().sort();
    if (JSON.stringify(actual) !== JSON.stringify(expected)) {
      failures.push(
        `grants: tcktr_app on public.${table} has [${actual.join(", ")}], expected [${expected.join(", ")}]`,
      );
    }
  }
  for (const row of data.tableGrants) {
    // SPEC §8.9: authenticated may SELECT notifications, and nothing else.
    if (
      row.grantee === "authenticated" &&
      row.table === "notifications" &&
      row.privilege === "SELECT"
    ) {
      continue;
    }
    if (deniedRoles.includes(row.grantee)) {
      failures.push(
        `grants: ${row.grantee} must not have ${row.privilege} on public.${row.table}`,
      );
    } else if (!knownTableGrantees.has(row.grantee)) {
      failures.push(
        `grants: unexpected grantee ${row.grantee} has ${row.privilege} on public.${row.table}`,
      );
    }
  }
  for (const row of data.columnGrants) {
    if (deniedRoles.includes(row.grantee)) {
      failures.push(
        `grants: ${row.grantee} must not have column ${row.privilege} on public.${row.table}.${row.column}`,
      );
    } else if (!knownTableGrantees.has(row.grantee)) {
      failures.push(
        `grants: unexpected grantee ${row.grantee} has column ${row.privilege} on public.${row.table}.${row.column}`,
      );
    }
  }
  const seenAllowedAuthenticatedRoutines = new Set<string>();
  for (const row of data.routineGrants) {
    if (row.grantee === "authenticated") {
      const key = `${row.schema}.${row.name}`;
      if (
        row.privilege !== "EXECUTE" ||
        !allowedAuthenticatedRoutineKeys.has(key)
      ) {
        failures.push(
          `grants: authenticated must not have ${row.privilege} on ${row.schema}.${row.name}`,
        );
      } else {
        seenAllowedAuthenticatedRoutines.add(key);
      }
      continue;
    }
    if (deniedRoles.includes(row.grantee)) {
      failures.push(
        `grants: ${row.grantee} must not have ${row.privilege} on ${row.schema}.${row.name}`,
      );
    } else if (!knownRoutineGrantees.has(row.grantee)) {
      failures.push(
        `grants: unexpected grantee ${row.grantee} has ${row.privilege} on ${row.schema}.${row.name}`,
      );
    }
  }
  for (const entry of allowedAuthenticatedRoutines) {
    if (
      !seenAllowedAuthenticatedRoutines.has(`${entry.schema}.${entry.name}`)
    ) {
      failures.push(
        `grants: authenticated must have EXECUTE on ${entry.schema}.${entry.name}`,
      );
    }
  }

  // 2. Explicit assertions: schema privileges.
  const schemaPrivilege = (role: string, schema: string) =>
    data.schemaPrivileges.find(
      (row) => row.role === role && row.schema === schema,
    );
  // P-17 residual trust: tcktr_app has no CREATE on schema public, so only
  // the P-16 definer trigger can nest an organizations quota update (depth>=2);
  // claimed direct writes are rejected at depth<=1, and the null-claims path is
  // the trusted postgres fixture/migration path.
  const appPublic = schemaPrivilege("tcktr_app", "public");
  const appPrivate = schemaPrivilege("tcktr_app", "private");
  if (!appPublic?.usage)
    failures.push("grants: tcktr_app must have USAGE on schema public");
  if (appPublic?.create)
    failures.push("grants: tcktr_app must not have CREATE on schema public");
  if (!appPrivate?.usage)
    failures.push("grants: tcktr_app must have USAGE on schema private");
  if (appPrivate?.create)
    failures.push("grants: tcktr_app must not have CREATE on schema private");
  const authenticatedPrivate = schemaPrivilege("authenticated", "private");
  if (!authenticatedPrivate?.usage) {
    failures.push(
      "grants: authenticated must have USAGE on schema private for the attachment storage policy",
    );
  }
  if (authenticatedPrivate?.create) {
    failures.push(
      "grants: authenticated must not have CREATE on schema private",
    );
  }
  for (const role of ["anon", "service_role", "tcktr_login"]) {
    const row = schemaPrivilege(role, "private");
    if (row?.usage) {
      failures.push(`grants: ${role} must not have USAGE on schema private`);
    }
  }

  // 3. Explicit assertions: definer helpers.
  const functionNames = functions.map((fn) => fn.name).sort();
  if (JSON.stringify(functionNames) !== JSON.stringify(expectedFunctions)) {
    failures.push(
      `functions: private functions are [${functionNames.join(", ")}], expected [${expectedFunctions.join(", ")}]`,
    );
  }
  for (const fn of functions) {
    if (!fn.security_definer) {
      failures.push(`functions: private.${fn.name} must be SECURITY DEFINER`);
    }
    if (fn.owner !== "postgres") {
      failures.push(
        `functions: private.${fn.name} must be owned by postgres, not ${fn.owner}`,
      );
    }
    const config = fn.config ?? [];
    if (
      !config.some((entry: string) =>
        /^search_path=(""|'')?$/.test(entry.replace(/\s+/g, "")),
      )
    ) {
      failures.push(
        `functions: private.${fn.name} must pin search_path = '' (found ${config.join(", ") || "none"})`,
      );
    }
    if (
      !internalOnlyRoutines.has(`private.${fn.name}`) &&
      ((fn.args ?? "").match(/\b(p_)?user_id\b/i) ||
        (fn.args ?? "").match(/\buser_id\b/i))
    ) {
      failures.push(`functions: private.${fn.name} accepts a user-id argument`);
    }
  }
  const appRoutineGrants = data.routineGrants.filter(
    (row) => row.grantee === "tcktr_app",
  );
  for (const fn of expectedFunctions) {
    const key = `private.${fn}`;
    const granted = appRoutineGrants.some(
      (row) =>
        row.schema === "private" &&
        row.name === fn &&
        row.privilege === "EXECUTE",
    );
    if (internalOnlyRoutines.has(key)) {
      if (granted) {
        failures.push(`grants: tcktr_app must not have EXECUTE on ${key}`);
      }
      continue;
    }
    if (!granted) {
      failures.push(`grants: tcktr_app must have EXECUTE on private.${fn}`);
    }
  }

  // 3. Explicit assertions: policies and triggers.
  const policyNames = policies.map((policy) => policy.name).sort();
  if (JSON.stringify(policyNames) !== JSON.stringify(expectedPolicies)) {
    failures.push(
      `policies: policies are [${policyNames.join(", ")}], expected [${expectedPolicies.join(", ")}]`,
    );
  }
  for (const policy of policies) {
    const expectedRoles = policyRoleExceptions[policy.name] ?? "{tcktr_app}";
    if (policy.roles !== expectedRoles) {
      failures.push(
        `policies: ${policy.name} targets ${policy.roles}, expected ${expectedRoles}`,
      );
    }
  }
  const triggerNames = triggers.map((trigger) => trigger.name).sort();
  if (JSON.stringify(triggerNames) !== JSON.stringify(expectedTriggers)) {
    failures.push(
      `triggers: triggers are [${triggerNames.join(", ")}], expected [${expectedTriggers.join(", ")}]`,
    );
  }
  for (const trigger of triggers) {
    if (trigger.enabled !== "O") {
      failures.push(
        `triggers: ${trigger.table}.${trigger.name} is not enabled (tgenabled=${trigger.enabled}), expected O`,
      );
    }
  }

  // 3. Explicit assertions: indexes.
  for (const index of expectedIndexes) {
    if (!data.indexes.includes(index)) {
      failures.push(`indexes: missing expected index ${index}`);
    }
  }

  // 4. Private counter tables: present, owned by postgres, FORCE RLS, the
  //    composite primary key, no policies and no API/app privilege.
  const privateTableNames = privateTables.map((table) => table.name);
  if (
    JSON.stringify(privateTableNames) !== JSON.stringify(expectedPrivateTables)
  ) {
    failures.push(
      `private tables: private tables are [${privateTableNames.join(", ")}], expected [${expectedPrivateTables.join(", ")}]`,
    );
  }
  for (const table of privateTables) {
    if (table.owner !== "postgres") {
      failures.push(
        `private tables: private.${table.name} must be owned by postgres, not ${table.owner}`,
      );
    }
    if (!table.rls) {
      failures.push(
        `private tables: private.${table.name} does not have row level security enabled`,
      );
    }
    if (!table.force_rls) {
      failures.push(
        `private tables: private.${table.name} does not have FORCE row level security`,
      );
    }
  }
  if (privatePolicies.length > 0) {
    failures.push(
      `private tables: private schema must have no policies, found [${privatePolicies.map((policy) => policy.name).join(", ")}]`,
    );
  }
  const counterPk = privatePrimaryKeys.find(
    (row) => row.table === "rate_limit_counters",
  );
  if (counterPk?.definition !== "PRIMARY KEY (user_id, bucket, window_start)") {
    failures.push(
      `private tables: private.rate_limit_counters primary key is ${counterPk?.definition ?? "missing"}, expected PRIMARY KEY (user_id, bucket, window_start)`,
    );
  }
  for (const row of privateTableGrants) {
    if (privateCounterRoles.includes(row.grantee)) {
      failures.push(
        `grants: ${row.grantee} must not have ${row.privilege} on private.${row.table}`,
      );
    } else if (!knownTableGrantees.has(row.grantee)) {
      failures.push(
        `grants: unexpected grantee ${row.grantee} has ${row.privilege} on private.${row.table}`,
      );
    }
  }

  // 4b. Storage bucket row and storage.objects policy inventory.
  if (data.storageBucket.length !== 1) {
    failures.push(
      `storage: expected exactly one attachments bucket row, found ${data.storageBucket.length}`,
    );
  } else {
    const bucket = data.storageBucket[0];
    if (bucket.name !== "attachments") {
      failures.push(
        `storage: bucket id/name is ${bucket.id}/${bucket.name}, expected attachments/attachments`,
      );
    }
    if (bucket.public !== false) {
      failures.push(
        "storage: attachments bucket must be private (public=false)",
      );
    }
    if (Number(bucket.file_size_limit) !== 10485760) {
      failures.push(
        `storage: attachments bucket file_size_limit is ${bucket.file_size_limit}, expected 10485760`,
      );
    }
    if (
      JSON.stringify(bucket.allowed_mime_types) !==
      JSON.stringify(expectedStorageMimeTypes)
    ) {
      failures.push(
        `storage: attachments bucket allowed_mime_types is ${JSON.stringify(bucket.allowed_mime_types)}, expected ${JSON.stringify(expectedStorageMimeTypes)}`,
      );
    }
  }

  const normalizedStoragePolicies = data.storagePolicies.map((policy) =>
    normalizePolicy(policy),
  );
  if (
    JSON.stringify(sorted(normalizedStoragePolicies)) !==
    JSON.stringify(sorted(expectedStoragePolicies))
  ) {
    failures.push(
      `storage: storage.objects policies are ${JSON.stringify(normalizedStoragePolicies)}, expected ${JSON.stringify(expectedStoragePolicies)}`,
    );
  }

  // 4c. realtime.messages policy inventory (SPEC §13): exactly one SELECT for
  // authenticated, scoped to the caller's notification topic. No INSERT or
  // presence policy exists.
  const normalizedRealtimePolicies = data.realtimePolicies.map((policy) =>
    normalizePolicy(policy),
  );
  if (
    JSON.stringify(sorted(normalizedRealtimePolicies)) !==
    JSON.stringify(sorted(expectedRealtimePolicies))
  ) {
    failures.push(
      `realtime: realtime.messages policies are ${JSON.stringify(normalizedRealtimePolicies)}, expected ${JSON.stringify(expectedRealtimePolicies)}`,
    );
  }

  // 5. Normalized snapshot.
  const relevantTableGrants = data.tableGrants.filter((row) =>
    relevantGrantees.has(row.grantee),
  );
  const relevantColumnGrants = data.columnGrants.filter((row) =>
    relevantGrantees.has(row.grantee),
  );
  const relevantRoutineGrants = data.routineGrants.filter((row) =>
    relevantGrantees.has(row.grantee),
  );
  const canonical = {
    roles: sorted(data.roles),
    roleMemberships: sorted(data.roleMemberships),
    tables: sorted(tables),
    policies: sorted(
      policies.map((policy) => ({
        table: policy.table,
        ...normalizePolicy(policy),
      })),
    ),
    functions: sorted(
      functions.map((fn) => ({
        schema: fn.schema,
        name: fn.name,
        args: fn.args,
        result: fn.result,
        securityDefiner: fn.security_definer,
        volatility: fn.volatility,
        config: fn.config,
        owner: fn.owner,
        source: normalize(fn.source),
      })),
    ),
    triggers: sorted(
      triggers.map((trigger) => ({
        name: trigger.name,
        table: trigger.table,
        function: trigger.function,
        enabled: trigger.enabled,
        definition: normalize(trigger.definition),
      })),
    ),
    tableGrants: sorted(relevantTableGrants),
    columnGrants: sorted(relevantColumnGrants),
    routineGrants: sorted(relevantRoutineGrants),
    schemaPrivileges: sorted(data.schemaPrivileges),
    indexes: sorted(data.indexes),
    privateTables: sorted(privateTables),
    privatePolicies: sorted(privatePolicies),
    privatePrimaryKeys: sorted(privatePrimaryKeys),
    privateTableGrants: sorted(privateTableGrants),
    storageBucket: sorted(
      data.storageBucket.map((bucket) => ({
        id: bucket.id,
        name: bucket.name,
        public: bucket.public,
        fileSizeLimit: bucket.file_size_limit,
        allowedMimeTypes: bucket.allowed_mime_types,
      })),
    ),
    storagePolicies: sorted(normalizedStoragePolicies),
    realtimePolicies: sorted(normalizedRealtimePolicies),
  };
  const hash = createHash("sha256")
    .update(JSON.stringify(canonical))
    .digest("hex");
  const counts = {
    tables: tables.length,
    policies: policies.length,
    functions: functions.length,
    triggers: triggers.length,
    grants:
      relevantTableGrants.length +
      relevantColumnGrants.length +
      relevantRoutineGrants.length +
      data.schemaPrivileges.length,
    indexes: data.indexes.length,
    privateTables: privateTables.length,
    storagePolicies: data.storagePolicies.length,
    realtimePolicies: data.realtimePolicies.length,
  };

  if (!skipSnapshot) {
    if (!existsSync(SNAPSHOT_PATH)) {
      failures.push(
        `snapshot: ${SNAPSHOT_PATH} is missing; run \`pnpm db:gate -- --write-snapshot\` and review the change`,
      );
    } else {
      const stored = JSON.parse(readFileSync(SNAPSHOT_PATH, "utf8"));
      if (stored.version !== 1 || stored.hash !== hash) {
        failures.push(
          `snapshot: catalog hash ${hash} does not match ${SNAPSHOT_PATH} (${stored.hash}); review and re-record with \`pnpm db:gate -- --write-snapshot\``,
        );
      }
    }
  }

  return { hash, counts };
}

async function run(
  client: pg.Client,
  options: { skipSnapshot?: boolean } = {},
) {
  const data = await collect(client);
  const failures: string[] = [];
  const snapshot = assertChecks(data, failures, options);
  return { data, failures, snapshot };
}

function report(failures: string[]) {
  for (const failure of failures) {
    console.error(`db gate: FAIL ${failure}`);
  }
}

const client = new pg.Client({ connectionString });

try {
  await client.connect();
  const identity = await client.query("select current_user as name");
  if (identity.rows[0]?.name !== "postgres") {
    console.error(
      `db gate: must run as the migration role (postgres), not ${identity.rows[0]?.name}`,
    );
    process.exit(1);
  }

  if (selftest) {
    await client.query(
      "drop table if exists public.__gate_selftest_unprotected",
    );
  }

  const baseline = await run(client, {
    skipSnapshot: writeSnapshot && !selftest,
  });

  if (selftest) {
    if (baseline.failures.length > 0) {
      report(baseline.failures);
      console.error("db gate: selftest requires a green baseline");
      process.exit(1);
    }

    let mutated!: Awaited<ReturnType<typeof run>>;
    let coverageFailure = false;
    let grantFailure = false;
    try {
      await client.query(
        "create table public.__gate_selftest_unprotected (id integer primary key)",
      );
      await client.query(
        "grant select on public.__gate_selftest_unprotected to tcktr_login",
      );

      mutated = await run(client, { skipSnapshot: true });
      coverageFailure = mutated.failures.some(
        (failure) =>
          failure.includes("__gate_selftest_unprotected") &&
          failure.includes("row level security"),
      );
      grantFailure = mutated.failures.some(
        (failure) =>
          failure.includes("__gate_selftest_unprotected") &&
          failure.includes("tcktr_login"),
      );
    } finally {
      await client.query(
        "drop table if exists public.__gate_selftest_unprotected",
      );
    }

    let definerMutated!: Awaited<ReturnType<typeof run>>;
    let definerFailure = false;
    try {
      await client.query(
        "alter function private.preview_invitation(text) security invoker",
      );
      definerMutated = await run(client, { skipSnapshot: true });
      definerFailure = definerMutated.failures.some(
        (failure) =>
          failure.includes("private.preview_invitation") &&
          failure.includes("SECURITY DEFINER"),
      );
    } finally {
      await client.query(
        "alter function private.preview_invitation(text) security definer",
      );
    }

    let privateGrantMutated!: Awaited<ReturnType<typeof run>>;
    let privateGrantFailure = false;
    try {
      await client.query(
        "grant select on private.rate_limit_counters to tcktr_login",
      );
      privateGrantMutated = await run(client, { skipSnapshot: true });
      privateGrantFailure = privateGrantMutated.failures.some(
        (failure) =>
          failure.includes("rate_limit_counters") &&
          failure.includes("tcktr_login"),
      );
    } finally {
      await client.query(
        "revoke select on private.rate_limit_counters from tcktr_login",
      );
    }

    report(mutated.failures);
    report(definerMutated.failures);
    report(privateGrantMutated.failures);

    const rejected =
      mutated.failures.length > 0 &&
      coverageFailure &&
      grantFailure &&
      definerFailure &&
      privateGrantFailure;
    if (!rejected) {
      console.error(
        "db gate: selftest FAILED — the gate did not reject the mutated schema",
      );
      process.exit(1);
    }

    const recovered = await run(client);
    if (recovered.failures.length > 0) {
      report(recovered.failures);
      console.error("db gate: selftest cleanup did not restore a green gate");
      process.exit(1);
    }

    console.log(
      "db gate: selftest PASS — mutation rejected, cleanup restored the clean schema",
    );
  } else {
    if (baseline.failures.length > 0) {
      report(baseline.failures);
      console.error(`db gate: FAILED (${baseline.failures.length} issue(s))`);
      process.exit(1);
    }

    if (writeSnapshot) {
      writeFileSync(
        SNAPSHOT_PATH,
        `${JSON.stringify(
          {
            version: 1,
            hash: baseline.snapshot.hash,
            counts: baseline.snapshot.counts,
            tables: expectedTables,
          },
          null,
          2,
        )}\n`,
      );
      console.log(`db gate: snapshot written to ${SNAPSHOT_PATH}`);
    }

    console.log(
      `db gate: OK — ${baseline.snapshot.counts.tables} tables, ${baseline.snapshot.counts.policies} policies, ${baseline.snapshot.counts.functions} functions, ${baseline.snapshot.counts.indexes} indexes (${baseline.snapshot.hash})`,
    );
  }
} finally {
  await client.end();
}
