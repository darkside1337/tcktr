import { createHash } from "node:crypto";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import pg from "pg";

import { assertLocalValue } from "../../lib/db/local-url.ts";
import { LOCAL_DIRECT_URL } from "./local-direct-url.mts";
import { checkSnapshotChain } from "./snapshot-chain.mts";

// SPEC §18 drift gate. Three parts:
//   1. generated coverage over every public table + the explicit grant allowlist,
//   2. explicit assertions for roles, grants, definer helpers and indexes,
//   3. a normalized sorted snapshot of policies, functions, grants and triggers.
// `--write-snapshot` is deliberate: a snapshot change is reviewed with the
// migration, never auto-accepted by a normal gate run.
const SNAPSHOT_PATH = "scripts/db/gate-snapshot.json";

if (existsSync(".env.test")) {
  process.loadEnvFile(".env.test");
}

const connectionString = process.env.DIRECT_DATABASE_URL ?? LOCAL_DIRECT_URL;
assertLocalValue("DIRECT_DATABASE_URL", connectionString);
const selftest = process.argv.includes("--selftest");
const writeSnapshot = process.argv.includes("--write-snapshot");

// Unconditional: a broken snapshot chain is a failure even when the catalog
// snapshot is being rewritten, and the selftest must exercise the same check.
const snapshotChainFailures = await checkSnapshotChain();
if (snapshotChainFailures.length > 0) {
  for (const failure of snapshotChainFailures) {
    console.error(`db gate: FAIL ${failure}`);
  }
  console.error(
    `db gate: FAILED (${snapshotChainFailures.length} snapshot chain issue(s))`,
  );
  process.exit(1);
}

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
  notifications: ["SELECT"],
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
  "bump_ticket_revision",
  "can_access_attachment",
  "can_read_notification",
  "can_upload_attachment",
  "can_view_ticket",
  "consume_rate_limit",
  "create_organization",
  "current_user_can_read",
  "current_user_id",
  "current_user_is_real",
  "delete_account",
  "demo_begin_purge",
  "demo_claim_slot",
  "demo_complete_purge",
  "demo_current_identity",
  "demo_finish_storage_reconciliation",
  "demo_identity_status",
  "demo_list_due_assignments",
  "demo_persona_marker_valid",
  "demo_provisioning_pair_ok",
  "demo_purge_domain",
  "demo_purge_preflight",
  "demo_reap_stale_provisioning",
  "demo_register_persona_identity",
  "demo_resolve_assignment",
  "demo_retire_assignment",
  "demo_seed_activate",
  "enforce_attachment_lifecycle",
  "enforce_demo_attachment_upload",
  "enforce_demo_invitation_scope",
  "enforce_demo_membership_scope",
  "enforce_demo_profile_avatar",
  "enforce_membership_status_side_effects",
  "enforce_ticket_change_audit",
  "enforce_ticket_membership_roles",
  "enforce_ticket_status_transitions",
  "enqueue_notifications",
  "ensure_profile",
  "expire_pending_attachments",
  "is_active_admin_or_owner",
  "is_active_customer",
  "is_active_staff",
  "is_demo_organization",
  "is_demo_user",
  "lock_membership_for_assignment",
  "membership_scope_visible",
  "my_accessible_profile_ids",
  "my_active_admin_or_owner_org_ids",
  "my_active_customer_org_ids",
  "my_active_staff_org_ids",
  "my_customer_ticket_ids",
  "my_real_admin_or_owner_org_ids",
  "preview_invitation",
  "protect_organization_next_ticket_number",
  "protect_organization_storage_used_bytes",
  "protect_single_owner",
  "reclaim_expired_attachment",
  "record_organization_slug",
  "reject_audit_mutation",
  "release_expired_attachment_claim",
  "set_updated_at",
  "ticket_revision",
  "user_can_view_ticket",
  "user_org_scope_ok",
];

const expectedPublicFunctions: string[] = [];

const expectedTriggers = [
  "audit_events_append_only",
  "invitations_enforce_demo_scope",
  "memberships_apply_status_side_effects",
  "memberships_enforce_demo_scope",
  "memberships_protect_single_owner",
  "memberships_set_updated_at",
  "message_attachments_enforce_demo_upload",
  "message_attachments_enforce_lifecycle",
  "organizations_protect_next_ticket_number",
  "organizations_protect_storage_used_bytes",
  "organizations_record_slug",
  "organizations_set_updated_at",
  "profiles_enforce_demo_avatar",
  "profiles_set_updated_at",
  "tickets_assign_number",
  "tickets_bump_revision_delete",
  "tickets_bump_revision_insert",
  "tickets_bump_revision_update",
  "tickets_enforce_membership_roles",
  "tickets_enforce_status_transitions",
  "tickets_require_change_audit",
  "tickets_set_updated_at",
];

const expectedPrivateTables = [
  "demo_assignments",
  "demo_issuance",
  "rate_limit_counters",
  "ticket_revisions",
];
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
  "message_attachments_pending_expiry_idx",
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

const expectedPrivateIndexes = [
  "demo_assignments_pkey",
  "demo_assignments_state_idx",
  "demo_assignments_token_hash_key",
  "demo_issuance_ip_issued_idx",
  "demo_issuance_pkey",
  "rate_limit_counters_pkey",
  "ticket_revisions_pkey",
];

const expectedPrivateUniqueIndexes = [
  "demo_assignments_pkey",
  "demo_assignments_token_hash_key",
  "demo_issuance_pkey",
  "rate_limit_counters_pkey",
  "ticket_revisions_pkey",
];

const expectedUniqueIndexes = [
  "audit_events_pkey",
  "invitations_one_pending_per_email_idx",
  "invitations_pkey",
  "invitations_token_hash_key",
  "memberships_one_active_owner_idx",
  "memberships_organization_id_id_key",
  "memberships_organization_id_user_id_key",
  "memberships_pkey",
  "message_attachments_pkey",
  "message_attachments_storage_path_key",
  "messages_idempotency_idx",
  "messages_organization_id_id_key",
  "messages_pkey",
  "notifications_pkey",
  "organization_slugs_pkey",
  "organizations_pkey",
  "organizations_slug_key",
  "profiles_pkey",
  "tickets_idempotency_idx",
  "tickets_organization_id_id_key",
  "tickets_organization_id_number_key",
  "tickets_pkey",
];

const expectedReachableSchemas: Record<string, string[]> = {
  tcktr_app: ["private", "public"],
  authenticated: [
    "auth",
    "extensions",
    "graphql",
    "graphql_public",
    "private",
    "public",
    "realtime",
    "storage",
    "supabase_functions",
  ],
};

const expectedReachableTables: Record<string, Record<string, string[]>> = {
  tcktr_app: {
    ...Object.fromEntries(
      Object.entries(expectedTablePrivileges).map(([table, privileges]) => [
        `public.${table}`,
        [...privileges].sort(),
      ]),
    ),
    "extensions.pg_stat_statements": ["SELECT"],
    "extensions.pg_stat_statements_info": ["SELECT"],
  },
  authenticated: {
    "extensions.pg_stat_statements": ["SELECT"],
    "extensions.pg_stat_statements_info": ["SELECT"],
    "public.notifications": ["SELECT"],
    "realtime.messages": ["INSERT", "SELECT", "UPDATE"],
    "realtime.subscription": ["SELECT"],
    "storage.buckets": ["DELETE", "INSERT", "SELECT", "UPDATE"],
    "storage.buckets_analytics": ["DELETE", "INSERT", "SELECT", "UPDATE"],
    "storage.buckets_vectors": ["SELECT"],
    "storage.iceberg_namespaces": ["SELECT"],
    "storage.iceberg_tables": ["SELECT"],
    "storage.objects": ["DELETE", "INSERT", "SELECT", "UPDATE"],
    "storage.s3_multipart_uploads": ["SELECT"],
    "storage.s3_multipart_uploads_parts": ["SELECT"],
    "storage.vector_indexes": ["SELECT"],
    "supabase_functions.hooks": [
      "DELETE",
      "INSERT",
      "REFERENCES",
      "SELECT",
      "TRIGGER",
      "TRUNCATE",
      "UPDATE",
    ],
    "supabase_functions.migrations": [
      "DELETE",
      "INSERT",
      "REFERENCES",
      "SELECT",
      "TRIGGER",
      "TRUNCATE",
      "UPDATE",
    ],
  },
};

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
const internalOnlyRoutines = new Set([
  "private.user_can_view_ticket",
  "private.demo_identity_status",
  "private.demo_persona_marker_valid",
  "private.demo_provisioning_pair_ok",
  "private.is_demo_user",
  "private.user_org_scope_ok",
]);
// Supabase's local stack grants EXECUTE to the API roles on these helper
// schemas by default. They are inventoried explicitly so any added routine
// reachable by tcktr_app or authenticated is a gate failure, not snapshot noise.
const expectedInfrastructureFunctions: Record<string, string[]> = {
  auth: ["email", "jwt", "role", "uid"],
  extensions: [
    "armor",
    "crypt",
    "dearmor",
    "decrypt",
    "decrypt_iv",
    "digest",
    "encrypt",
    "encrypt_iv",
    "gen_random_bytes",
    "gen_random_uuid",
    "gen_salt",
    "grant_pg_cron_access",
    "grant_pg_graphql_access",
    "grant_pg_net_access",
    "hmac",
    "pg_stat_statements",
    "pg_stat_statements_info",
    "pgp_armor_headers",
    "pgp_key_id",
    "pgp_pub_decrypt",
    "pgp_pub_decrypt_bytea",
    "pgp_pub_encrypt",
    "pgp_pub_encrypt_bytea",
    "pgp_sym_decrypt",
    "pgp_sym_decrypt_bytea",
    "pgp_sym_encrypt",
    "pgp_sym_encrypt_bytea",
    "pgrst_ddl_watch",
    "pgrst_drop_watch",
    "set_graphql_placeholder",
    "uuid_generate_v1",
    "uuid_generate_v1mc",
    "uuid_generate_v3",
    "uuid_generate_v4",
    "uuid_generate_v5",
    "uuid_nil",
    "uuid_ns_dns",
    "uuid_ns_oid",
    "uuid_ns_url",
    "uuid_ns_x500",
  ],
  graphql_public: ["graphql"],
  realtime: [
    "apply_rls",
    "authorize",
    "broadcast_changes",
    "build_prepared_statement_sql",
    "cast",
    "check_equality_op",
    "filters_hash",
    "is_visible_through_filters",
    "list_changes",
    "list_changes_sync",
    "quote_wal2json",
    "send",
    "send_binary",
    "settled_changes",
    "subscription_check_filters",
    "to_regrole",
    "topic",
    "wal2json_escape_identifier",
  ],
  storage: [
    "allow_any_operation",
    "allow_only_operation",
    "can_insert_object",
    "enforce_bucket_lifecycle_service_role",
    "enforce_bucket_name_length",
    "enforce_versioning_status_transition",
    "extension",
    "filename",
    "foldername",
    "get_common_prefix",
    "get_size_by_bucket",
    "list_multipart_uploads_with_delimiter",
    "list_objects_with_delimiter",
    "operation",
    "protect_bucket_control_columns",
    "protect_delete",
    "search",
    "search_by_timestamp",
    "search_v2",
    "update_updated_at_column",
  ],
};
const expectedReachableFunctions: Record<string, string[]> = {
  tcktr_app: [
    ...Object.entries(expectedInfrastructureFunctions).flatMap(
      ([schema, names]) => names.map((name) => `${schema}.${name}`),
    ),
    ...expectedFunctions
      .filter((name) => !internalOnlyRoutines.has(`private.${name}`))
      .map((name) => `private.${name}`),
  ].sort(),
  authenticated: [
    ...Object.entries(expectedInfrastructureFunctions).flatMap(
      ([schema, names]) => names.map((name) => `${schema}.${name}`),
    ),
    ...allowedAuthenticatedRoutines.map(
      (entry) => `${entry.schema}.${entry.name}`,
    ),
    "supabase_functions.http_request",
  ].sort(),
};
const expectedProtectedRelations = [
  { schema: "realtime", table: "messages" },
  { schema: "storage", table: "objects" },
];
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
const expectedStorageBuckets = [
  {
    id: "attachments",
    name: "attachments",
    public: false,
    fileSizeLimit: "10485760",
    allowedMimeTypes: expectedStorageMimeTypes,
  },
  {
    id: "avatars",
    name: "avatars",
    public: false,
    fileSizeLimit: "2097152",
    allowedMimeTypes: ["image/png", "image/jpeg", "image/webp"],
  },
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
const expectedRealtimePublication = [
  { schema: "public", table: "notifications" },
];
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

function hashText(value: string) {
  return createHash("sha256").update(value).digest("hex");
}

function policyDefinitionHash(policy: {
  name: string;
  permissive: string;
  roles: string;
  cmd: string;
  qual: string | null;
  with_check: string | null;
}) {
  return hashText(JSON.stringify(normalizePolicy(policy)));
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
             rolbypassrls as bypass_rls, rolsuper as super,
             rolcreatedb as create_db, rolcreaterole as create_role
      from pg_roles
      where rolname in ('anon', 'authenticated', 'tcktr_app', 'tcktr_login')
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
      where n.nspname in ('private', 'public')
      order by 1, 2, 3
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

  const reachableSchemas = (
    await client.query(`
      select r.rolname as role, n.nspname as schema,
             has_schema_privilege(r.rolname, n.oid, 'USAGE') as usage,
             has_schema_privilege(r.rolname, n.oid, 'CREATE') as create
      from pg_roles r
      cross join pg_namespace n
      where r.rolname in ('tcktr_app', 'authenticated')
        and n.nspname not in ('pg_catalog', 'information_schema')
        and n.nspname not like 'pg_toast%'
        and n.nspname not like 'pg_temp%'
        and (
          has_schema_privilege(r.rolname, n.oid, 'USAGE')
          or has_schema_privilege(r.rolname, n.oid, 'CREATE')
        )
      order by 1, 2
    `)
  ).rows;

  const reachableTables = (
    await client.query(`
      select r.rolname as role, n.nspname as schema, c.relname as table,
             has_table_privilege(r.rolname, c.oid, 'SELECT') as sel,
             has_table_privilege(r.rolname, c.oid, 'INSERT') as ins,
             has_table_privilege(r.rolname, c.oid, 'UPDATE') as upd,
             has_table_privilege(r.rolname, c.oid, 'DELETE') as del,
             has_table_privilege(r.rolname, c.oid, 'TRUNCATE') as trunc,
             has_table_privilege(r.rolname, c.oid, 'REFERENCES') as refs,
             has_table_privilege(r.rolname, c.oid, 'TRIGGER') as trig
      from pg_roles r
      cross join pg_class c
      join pg_namespace n on n.oid = c.relnamespace
      where r.rolname in ('tcktr_app', 'authenticated')
        and c.relkind in ('r', 'p', 'v', 'm', 'f')
        and n.nspname not in ('pg_catalog', 'information_schema')
        and n.nspname not like 'pg_toast%'
        and n.nspname not like 'pg_temp%'
        and (
          has_table_privilege(r.rolname, c.oid, 'SELECT')
          or has_table_privilege(r.rolname, c.oid, 'INSERT')
          or has_table_privilege(r.rolname, c.oid, 'UPDATE')
          or has_table_privilege(r.rolname, c.oid, 'DELETE')
          or has_table_privilege(r.rolname, c.oid, 'TRUNCATE')
          or has_table_privilege(r.rolname, c.oid, 'REFERENCES')
          or has_table_privilege(r.rolname, c.oid, 'TRIGGER')
        )
      order by 1, 2, 3
    `)
  ).rows.map((row) => ({
    role: row.role,
    schema: row.schema,
    table: row.table,
    privileges: [
      row.sel && "SELECT",
      row.ins && "INSERT",
      row.upd && "UPDATE",
      row.del && "DELETE",
      row.trunc && "TRUNCATE",
      row.refs && "REFERENCES",
      row.trig && "TRIGGER",
    ]
      .filter(Boolean)
      .sort(),
  }));

  const reachableFunctions = (
    await client.query(`
      select r.rolname as role, n.nspname as schema, p.proname as name,
             pg_get_function_identity_arguments(p.oid) as args
      from pg_roles r
      cross join pg_proc p
      join pg_namespace n on n.oid = p.pronamespace
      where r.rolname in ('tcktr_app', 'authenticated')
        and n.nspname not in ('pg_catalog', 'information_schema')
        and n.nspname not like 'pg_toast%'
        and n.nspname not like 'pg_temp%'
        and has_function_privilege(r.rolname, p.oid, 'EXECUTE')
      order by 1, 2, 3, 4
    `)
  ).rows;

  const indexes = (
    await client.query(`
      select c.relname as name,
             i.indisunique as is_unique,
             pg_get_indexdef(i.indexrelid) as definition
      from pg_index i
      join pg_class c on c.oid = i.indexrelid
      join pg_namespace n on n.oid = c.relnamespace
      where n.nspname = 'public'
      order by 1
    `)
  ).rows;

  const privateIndexes = (
    await client.query(`
      select c.relname as name,
             i.indisunique as is_unique,
             pg_get_indexdef(i.indexrelid) as definition
      from pg_index i
      join pg_class c on c.oid = i.indexrelid
      join pg_namespace n on n.oid = c.relnamespace
      where n.nspname = 'private'
      order by 1
    `)
  ).rows;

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

  // Every default ACL row, including namespace 0 (global defaults). The app
  // schemas are asserted explicitly below; the rest are snapshotted so a
  // schema-scoped default grant cannot change without a deliberate snapshot
  // update. aclexplode maps PUBLIC (grantee OID 0) to the synthetic '-' with
  // regrole output, so name it explicitly.
  const defaultPrivileges = (
    await client.query(`
      select pg_get_userbyid(d.defaclrole) as owner,
             coalesce(n.nspname, 'global') as schema,
             d.defaclobjtype as object_type,
             case when a.grantee = 0 then 'PUBLIC'
                  else pg_get_userbyid(a.grantee) end as grantee,
             a.privilege_type as privilege
      from pg_default_acl d
      left join pg_namespace n on n.oid = d.defaclnamespace
      cross join lateral aclexplode(d.defaclacl) a
      order by 1, 2, 3, 4, 5
    `)
  ).rows;

  const constraints = (
    await client.query(`
      select n.nspname as schema,
             c.relname as table,
             con.conname as name,
             con.contype as type,
             con.convalidated as validated,
             pg_get_constraintdef(con.oid) as definition
      from pg_constraint con
      join pg_class c on c.oid = con.conrelid
      join pg_namespace n on n.oid = c.relnamespace
      where n.nspname in ('public', 'private')
      order by 1, 2, 3
    `)
  ).rows;

  const protectedRelations = (
    await client.query(`
      select n.nspname as schema,
             c.relname as table,
             c.relrowsecurity as rls,
             c.relforcerowsecurity as force_rls,
             c.relowner::regrole::text as owner
      from pg_class c
      join pg_namespace n on n.oid = c.relnamespace
      where (n.nspname = 'storage' and c.relname = 'objects')
         or (n.nspname = 'realtime' and c.relname = 'messages')
      order by 1, 2
    `)
  ).rows;

  const storageBucket = (
    await client.query(`
      select id, name, public, file_size_limit::text as file_size_limit,
             allowed_mime_types
      from storage.buckets
      order by id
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

  const realtimePublication = (
    await client.query(`
      select schemaname as schema, tablename as table
      from pg_publication_tables
      where pubname = 'supabase_realtime'
      order by 1, 2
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
    reachableSchemas,
    reachableTables,
    reachableFunctions,
    indexes,
    privateIndexes,
    privateTables,
    privatePolicies,
    privateTableGrants,
    defaultPrivileges,
    constraints,
    protectedRelations,
    storageBucket,
    storagePolicies,
    realtimePolicies,
    realtimePublication,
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
    constraints,
    protectedRelations,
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
    if (app.create_db) failures.push("roles: tcktr_app must not have CREATEDB");
    if (app.create_role)
      failures.push("roles: tcktr_app must not have CREATEROLE");
  }
  if (!login) {
    failures.push("roles: tcktr_login is missing (run `pnpm db:env`)");
  } else {
    if (!login.can_login) failures.push("roles: tcktr_login must be LOGIN");
    if (login.inherit) failures.push("roles: tcktr_login must be NOINHERIT");
    if (login.bypass_rls)
      failures.push("roles: tcktr_login must not have BYPASSRLS");
    if (login.super) failures.push("roles: tcktr_login must not be SUPERUSER");
    if (login.create_db)
      failures.push("roles: tcktr_login must not have CREATEDB");
    if (login.create_role)
      failures.push("roles: tcktr_login must not have CREATEROLE");
  }
  for (const roleName of ["anon", "authenticated"]) {
    const role = roles.find((row) => row.name === roleName);
    if (!role) {
      failures.push(`roles: ${roleName} is missing`);
      continue;
    }
    if (role.bypass_rls) {
      failures.push(`roles: ${roleName} must not have BYPASSRLS`);
    }
    if (role.super) failures.push(`roles: ${roleName} must not be SUPERUSER`);
    if (role.create_db) {
      failures.push(`roles: ${roleName} must not have CREATEDB`);
    }
    if (role.create_role) {
      failures.push(`roles: ${roleName} must not have CREATEROLE`);
    }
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
  const notificationUpdateColumns = data.columnGrants
    .filter(
      (row) =>
        row.grantee === "tcktr_app" &&
        row.table === "notifications" &&
        row.privilege === "UPDATE",
    )
    .map((row) => row.column)
    .sort();
  if (
    JSON.stringify(notificationUpdateColumns) !== JSON.stringify(["read_at"])
  ) {
    failures.push(
      `grants: tcktr_app UPDATE on public.notifications columns is [${notificationUpdateColumns.join(", ")}], expected [read_at]`,
    );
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

  const deniedDefaultFunctionGrantees = [...deniedRoles, "tcktr_app"];
  const appDefaultPrivilegeSchemas = new Set(["global", "private", "public"]);
  for (const row of data.defaultPrivileges) {
    if (
      row.owner === "postgres" &&
      row.object_type === "f" &&
      row.privilege === "EXECUTE" &&
      appDefaultPrivilegeSchemas.has(row.schema) &&
      deniedDefaultFunctionGrantees.includes(row.grantee)
    ) {
      failures.push(
        `grants: default ${row.privilege} on functions in ${row.schema} for ${row.owner} must not be granted to ${row.grantee}`,
      );
    }
  }

  // 2b. Explicit assertions: exact reachable schemas, tables and functions for
  // the API/app roles. Supabase's own grants are inventoried above; any extra
  // reachable object is a failure even before the snapshot hash is checked.
  for (const role of ["tcktr_app", "authenticated"]) {
    const reachableSchemaRows = data.reachableSchemas.filter(
      (row) => row.role === role,
    );
    const actualSchemas = reachableSchemaRows.map((row) => row.schema).sort();
    const expectedSchemas = [...expectedReachableSchemas[role]].sort();
    for (const schema of actualSchemas) {
      if (!expectedSchemas.includes(schema)) {
        failures.push(
          `reachability: ${role} unexpectedly reaches schema ${schema}`,
        );
      }
    }
    for (const schema of expectedSchemas) {
      if (!actualSchemas.includes(schema)) {
        failures.push(`reachability: ${role} is missing schema ${schema}`);
      }
    }
    for (const row of reachableSchemaRows) {
      if (row.create) {
        failures.push(
          `reachability: ${role} must not have CREATE on schema ${row.schema}`,
        );
      }
    }

    const actualTables = new Map(
      data.reachableTables
        .filter((row) => row.role === role)
        .map((row) => [`${row.schema}.${row.table}`, row.privileges]),
    );
    const expectedTables = expectedReachableTables[role];
    for (const key of actualTables.keys()) {
      if (!(key in expectedTables)) {
        failures.push(
          `reachability: ${role} unexpectedly reaches table ${key}`,
        );
      }
    }
    for (const [key, expectedPrivileges] of Object.entries(expectedTables)) {
      const actualPrivileges = actualTables.get(key);
      if (!actualPrivileges) {
        failures.push(`reachability: ${role} is missing table ${key}`);
        continue;
      }
      const actualSorted = [...actualPrivileges].sort();
      const expectedSorted = [...expectedPrivileges].sort();
      if (JSON.stringify(actualSorted) !== JSON.stringify(expectedSorted)) {
        failures.push(
          `reachability: ${role} on ${key} has [${actualSorted.join(", ")}], expected [${expectedSorted.join(", ")}]`,
        );
      }
    }

    const actualFunctions = new Set(
      data.reachableFunctions
        .filter((row) => row.role === role)
        .map((row) => `${row.schema}.${row.name}`),
    );
    const expectedFunctionsForRole = new Set(expectedReachableFunctions[role]);
    for (const key of actualFunctions) {
      if (!expectedFunctionsForRole.has(key)) {
        failures.push(
          `reachability: ${role} unexpectedly reaches function ${key}`,
        );
      }
    }
    for (const key of expectedFunctionsForRole) {
      if (!actualFunctions.has(key)) {
        failures.push(`reachability: ${role} is missing function ${key}`);
      }
    }
  }

  // 3. Explicit assertions: definer helpers.
  const privateFunctions = functions.filter((fn) => fn.schema === "private");
  const publicFunctions = functions.filter((fn) => fn.schema === "public");
  const functionNames = privateFunctions.map((fn) => fn.name).sort();
  if (JSON.stringify(functionNames) !== JSON.stringify(expectedFunctions)) {
    failures.push(
      `functions: private functions are [${functionNames.join(", ")}], expected [${expectedFunctions.join(", ")}]`,
    );
  }
  const publicFunctionNames = publicFunctions.map((fn) => fn.name).sort();
  if (
    JSON.stringify(publicFunctionNames) !==
    JSON.stringify(expectedPublicFunctions)
  ) {
    failures.push(
      `functions: public functions are [${publicFunctionNames.join(", ")}], expected [${expectedPublicFunctions.join(", ")}]`,
    );
  }
  for (const fn of functions) {
    const qualified = `${fn.schema}.${fn.name}`;
    if (!fn.security_definer) {
      failures.push(`functions: ${qualified} must be SECURITY DEFINER`);
    }
    if (fn.owner !== "postgres") {
      failures.push(
        `functions: ${qualified} must be owned by postgres, not ${fn.owner}`,
      );
    }
    const config = fn.config ?? [];
    if (
      !config.some((entry: string) =>
        /^search_path=(""|'')?$/.test(entry.replace(/\s+/g, "")),
      )
    ) {
      failures.push(
        `functions: ${qualified} must pin search_path = '' (found ${config.join(", ") || "none"})`,
      );
    }
    if (
      !internalOnlyRoutines.has(qualified) &&
      (fn.args ?? "").match(/\b(p_)?user_id\b/i)
    ) {
      failures.push(`functions: ${qualified} accepts a user-id argument`);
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
  const indexNames = data.indexes.map((index) => index.name).sort();
  for (const index of expectedIndexes) {
    if (!indexNames.includes(index)) {
      failures.push(`indexes: missing expected index ${index}`);
    }
  }
  for (const index of indexNames) {
    if (!expectedIndexes.includes(index)) {
      failures.push(`indexes: unexpected index ${index}`);
    }
  }
  for (const name of expectedUniqueIndexes) {
    const index = data.indexes.find((row) => row.name === name);
    if (index && !index.is_unique) {
      failures.push(`indexes: expected unique index ${name} is not UNIQUE`);
    }
  }
  const privateIndexNames = data.privateIndexes
    .map((index) => index.name)
    .sort();
  for (const index of expectedPrivateIndexes) {
    if (!privateIndexNames.includes(index)) {
      failures.push(`indexes: missing expected private index private.${index}`);
    }
  }
  for (const index of privateIndexNames) {
    if (!expectedPrivateIndexes.includes(index)) {
      failures.push(`indexes: unexpected private index private.${index}`);
    }
  }
  for (const name of expectedPrivateUniqueIndexes) {
    const index = data.privateIndexes.find((row) => row.name === name);
    if (index && !index.is_unique) {
      failures.push(
        `indexes: expected unique private index private.${name} is not UNIQUE`,
      );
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
  const counterPk = constraints.find(
    (row) =>
      row.schema === "private" &&
      row.table === "rate_limit_counters" &&
      row.type === "p",
  );
  if (
    counterPk?.definition !== "PRIMARY KEY (user_id, bucket, window_start)" ||
    counterPk?.validated !== true
  ) {
    failures.push(
      `private tables: private.rate_limit_counters primary key is ${counterPk?.definition ?? "missing"}, expected PRIMARY KEY (user_id, bucket, window_start)`,
    );
  }
  const revisionPk = constraints.find(
    (row) =>
      row.schema === "private" &&
      row.table === "ticket_revisions" &&
      row.type === "p",
  );
  if (
    revisionPk?.definition !== "PRIMARY KEY (organization_id)" ||
    revisionPk?.validated !== true
  ) {
    failures.push(
      `private tables: private.ticket_revisions primary key is ${revisionPk?.definition ?? "missing"}, expected PRIMARY KEY (organization_id)`,
    );
  }
  const demoAssignmentPk = constraints.find(
    (row) =>
      row.schema === "private" &&
      row.table === "demo_assignments" &&
      row.type === "p",
  );
  if (
    demoAssignmentPk?.definition !== "PRIMARY KEY (id)" ||
    demoAssignmentPk?.validated !== true
  ) {
    failures.push(
      `private tables: private.demo_assignments primary key is ${demoAssignmentPk?.definition ?? "missing"}, expected PRIMARY KEY (id)`,
    );
  }
  const demoIssuancePk = constraints.find(
    (row) =>
      row.schema === "private" &&
      row.table === "demo_issuance" &&
      row.type === "p",
  );
  if (
    demoIssuancePk?.definition !== "PRIMARY KEY (id)" ||
    demoIssuancePk?.validated !== true
  ) {
    failures.push(
      `private tables: private.demo_issuance primary key is ${demoIssuancePk?.definition ?? "missing"}, expected PRIMARY KEY (id)`,
    );
  }
  for (const constraint of constraints) {
    if (constraint.type === "f" && !constraint.validated) {
      failures.push(
        `constraints: ${constraint.schema}.${constraint.table}.${constraint.name} foreign key is NOT VALID`,
      );
    }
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

  // 4b. Storage bucket rows and storage.objects policy inventory.
  const normalizedStorageBuckets = data.storageBucket.map((bucket) => ({
    id: bucket.id,
    name: bucket.name,
    public: bucket.public,
    fileSizeLimit: bucket.file_size_limit,
    allowedMimeTypes: bucket.allowed_mime_types,
  }));
  if (data.storageBucket.length !== expectedStorageBuckets.length) {
    failures.push(
      `storage: expected exactly ${expectedStorageBuckets.length} bucket rows (attachments, avatars), found ${data.storageBucket.length}`,
    );
  }
  if (
    JSON.stringify(sorted(normalizedStorageBuckets)) !==
    JSON.stringify(sorted(expectedStorageBuckets))
  ) {
    failures.push(
      `storage: buckets are ${JSON.stringify(normalizedStorageBuckets)}, expected ${JSON.stringify(expectedStorageBuckets)}`,
    );
  }

  for (const expected of expectedProtectedRelations) {
    const relation = protectedRelations.find(
      (row) => row.schema === expected.schema && row.table === expected.table,
    );
    if (!relation) {
      failures.push(`rls: ${expected.schema}.${expected.table} is missing`);
      continue;
    }
    if (!relation.rls) {
      failures.push(
        `rls: ${expected.schema}.${expected.table} does not have row level security enabled`,
      );
    }
    // These relations are owned by Supabase's storage/realtime admin roles, not
    // the API roles. The local stack ships them with relrowsecurity=true and
    // relforcerowsecurity=false; forcing RLS would change Supabase-owned
    // catalogs and affect the owner roles, so pin the shipped state exactly.
    if (relation.force_rls !== false) {
      failures.push(
        `rls: ${expected.schema}.${expected.table} relforcerowsecurity must remain false (Supabase-owned relation)`,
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
  const normalizedRealtimePublication = data.realtimePublication.map((row) => ({
    schema: row.schema,
    table: row.table,
  }));
  const realtimePublicationNames = normalizedRealtimePublication
    .map((row) => `${row.schema}.${row.table}`)
    .sort();
  const expectedRealtimePublicationNames = expectedRealtimePublication
    .map((row) => `${row.schema}.${row.table}`)
    .sort();
  if (
    JSON.stringify(realtimePublicationNames) !==
    JSON.stringify(expectedRealtimePublicationNames)
  ) {
    failures.push(
      `realtime: supabase_realtime publication tables are [${realtimePublicationNames.join(", ")}], expected [${expectedRealtimePublicationNames.join(", ")}]`,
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
        definitionHash: policyDefinitionHash(policy),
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
    reachableSchemas: sorted(data.reachableSchemas),
    reachableTables: sorted(data.reachableTables),
    reachableFunctions: sorted(data.reachableFunctions),
    indexes: sorted(
      data.indexes.map((index) => ({
        name: index.name,
        definitionHash: hashText(normalize(index.definition) ?? ""),
      })),
    ),
    privateIndexes: sorted(
      data.privateIndexes.map((index) => ({
        name: index.name,
        definitionHash: hashText(normalize(index.definition) ?? ""),
      })),
    ),
    privateTables: sorted(privateTables),
    privatePolicies: sorted(
      privatePolicies.map((policy) => ({
        schema: policy.schema,
        table: policy.table,
        ...normalizePolicy(policy),
        definitionHash: policyDefinitionHash(policy),
      })),
    ),
    privateTableGrants: sorted(privateTableGrants),
    defaultPrivileges: sorted(data.defaultPrivileges),
    constraints: sorted(
      constraints.map((constraint) => ({
        schema: constraint.schema,
        table: constraint.table,
        name: constraint.name,
        type: constraint.type,
        validated: constraint.validated,
        definition: normalize(constraint.definition),
      })),
    ),
    protectedRelations: sorted(protectedRelations),
    storageBucket: sorted(normalizedStorageBuckets),
    storagePolicies: sorted(normalizedStoragePolicies),
    realtimePolicies: sorted(normalizedRealtimePolicies),
    realtimePublication: sorted(normalizedRealtimePublication),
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
    privateIndexes: data.privateIndexes.length,
    constraints: constraints.length,
    reachableSchemas: data.reachableSchemas.length,
    reachableTables: data.reachableTables.length,
    reachableFunctions: data.reachableFunctions.length,
    privateTables: privateTables.length,
    defaultPrivileges: data.defaultPrivileges.length,
    storagePolicies: data.storagePolicies.length,
    realtimePolicies: data.realtimePolicies.length,
    realtimePublication: data.realtimePublication.length,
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
    await client.query("drop schema if exists __gate_selftest_extra cascade");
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

    // A public-schema SECURITY DEFINER helper without a pinned search_path
    // must not escape the definer-helper assertions.
    let publicDefinerMutated!: Awaited<ReturnType<typeof run>>;
    let publicDefinerFailure = false;
    try {
      await client.query(
        "create function public.__gate_selftest_public_definer() returns integer language sql security definer as 'select 1'",
      );
      await client.query(
        "revoke all on function public.__gate_selftest_public_definer() from public",
      );
      publicDefinerMutated = await run(client, { skipSnapshot: true });
      publicDefinerFailure = publicDefinerMutated.failures.some(
        (failure) =>
          failure.includes(
            "functions: public.__gate_selftest_public_definer",
          ) && failure.includes("search_path"),
      );
    } finally {
      await client.query(
        "drop function if exists public.__gate_selftest_public_definer()",
      );
    }

    // An unexpected extra storage bucket must fail the exact bucket inventory.
    let storageBucketMutated!: Awaited<ReturnType<typeof run>>;
    let storageBucketFailure = false;
    try {
      await client.query(
        "insert into storage.buckets (id, name, public) values ('__gate_selftest_extra_bucket', '__gate_selftest_extra_bucket', true)",
      );
      storageBucketMutated = await run(client, { skipSnapshot: true });
      storageBucketFailure = storageBucketMutated.failures.some(
        (failure) =>
          failure.includes("storage:") &&
          failure.includes("__gate_selftest_extra_bucket"),
      );
    } finally {
      await client.query("set session_replication_role = replica");
      try {
        await client.query(
          "delete from storage.buckets where id = '__gate_selftest_extra_bucket'",
        );
      } finally {
        await client.query("set session_replication_role = origin");
      }
    }

    // Missing notifications publication membership must fail the gate.
    let realtimePublicationMutated!: Awaited<ReturnType<typeof run>>;
    let realtimePublicationFailure = false;
    try {
      await client.query(
        "alter publication supabase_realtime drop table public.notifications",
      );
      realtimePublicationMutated = await run(client, { skipSnapshot: true });
      realtimePublicationFailure = realtimePublicationMutated.failures.some(
        (failure) =>
          failure.includes("realtime:") &&
          failure.includes("public.notifications"),
      );
    } finally {
      await client.query(
        "alter publication supabase_realtime add table public.notifications",
      );
    }

    // A dropped private-schema index must fail the index inventory.
    let privateIndexMutated!: Awaited<ReturnType<typeof run>>;
    let privateIndexFailure = false;
    try {
      await client.query("drop index private.demo_issuance_ip_issued_idx");
      privateIndexMutated = await run(client, { skipSnapshot: true });
      privateIndexFailure = privateIndexMutated.failures.some(
        (failure) =>
          failure.includes("private index") &&
          failure.includes("demo_issuance_ip_issued_idx"),
      );
    } finally {
      await client.query(
        "create index if not exists demo_issuance_ip_issued_idx on private.demo_issuance (ip_hash, issued_at desc)",
      );
    }

    // (a) A unique index replaced by a non-unique index with the same name.
    let indexMutated!: Awaited<ReturnType<typeof run>>;
    let indexUniqueFailure = false;
    let indexSnapshotFailure = false;
    try {
      await client.query("drop index public.messages_idempotency_idx");
      await client.query(
        "create index messages_idempotency_idx on public.messages using btree (organization_id, ticket_id, author_user_id, idempotency_key) where (idempotency_key is not null)",
      );
      indexMutated = await run(client);
      indexUniqueFailure = indexMutated.failures.some(
        (failure) =>
          failure.includes("messages_idempotency_idx") &&
          failure.includes("not UNIQUE"),
      );
      indexSnapshotFailure = indexMutated.failures.some((failure) =>
        failure.includes("snapshot:"),
      );
    } finally {
      await client.query(
        "drop index if exists public.messages_idempotency_idx",
      );
      await client.query(
        "create unique index if not exists messages_idempotency_idx on public.messages using btree (organization_id, ticket_id, author_user_id, idempotency_key) where (idempotency_key is not null)",
      );
    }

    // (b) A public foreign key dropped from the catalog.
    let fkMutated!: Awaited<ReturnType<typeof run>>;
    let fkFailure = false;
    try {
      await client.query(
        "alter table public.audit_events drop constraint audit_events_actor_user_id_profiles_id_fkey",
      );
      fkMutated = await run(client);
      fkFailure = fkMutated.failures.some((failure) =>
        failure.includes("snapshot:"),
      );
    } finally {
      await client.query(`
        do $$
        begin
          if not exists (
            select 1
            from pg_constraint
            where conname = 'audit_events_actor_user_id_profiles_id_fkey'
              and conrelid = 'public.audit_events'::regclass
          ) then
            alter table public.audit_events
              add constraint audit_events_actor_user_id_profiles_id_fkey
              foreign key (actor_user_id) references public.profiles(id)
              on delete restrict;
          end if;
        end
        $$;
      `);
    }

    // (c) An extra schema and table granted to tcktr_app.
    let reachabilityMutated!: Awaited<ReturnType<typeof run>>;
    let extraSchemaFailure = false;
    let extraTableFailure = false;
    let reachabilitySnapshotFailure = false;
    try {
      await client.query("create schema __gate_selftest_extra");
      await client.query(
        "create table __gate_selftest_extra.items (id integer)",
      );
      await client.query(
        "grant usage on schema __gate_selftest_extra to tcktr_app",
      );
      await client.query(
        "grant select on __gate_selftest_extra.items to tcktr_app",
      );
      reachabilityMutated = await run(client);
      extraSchemaFailure = reachabilityMutated.failures.some(
        (failure) =>
          failure.includes("reachability: tcktr_app") &&
          failure.includes("schema __gate_selftest_extra"),
      );
      extraTableFailure = reachabilityMutated.failures.some(
        (failure) =>
          failure.includes("reachability: tcktr_app") &&
          failure.includes("table __gate_selftest_extra.items"),
      );
      reachabilitySnapshotFailure = reachabilityMutated.failures.some(
        (failure) => failure.includes("snapshot:"),
      );
    } finally {
      await client.query("drop schema if exists __gate_selftest_extra cascade");
    }

    // (d) The API role gains BYPASSRLS. Supabase's reserved `authenticated`
    // role can only be altered as superuser; the mutation and cleanup use a
    // local supabase_admin connection while the gate still inspects as postgres.
    let roleMutated!: Awaited<ReturnType<typeof run>>;
    let roleBypassRlsFailure = false;
    let roleSnapshotFailure = false;
    const adminConnection = new URL(connectionString);
    adminConnection.username = "supabase_admin";
    const adminClient = new pg.Client({
      connectionString: adminConnection.toString(),
    });
    await adminClient.connect();
    try {
      await adminClient.query("alter role authenticated bypassrls");
      roleMutated = await run(client);
      roleBypassRlsFailure = roleMutated.failures.some((failure) =>
        failure.includes("roles: authenticated must not have BYPASSRLS"),
      );
      roleSnapshotFailure = roleMutated.failures.some((failure) =>
        failure.includes("snapshot:"),
      );
    } finally {
      try {
        await adminClient.query("alter role authenticated nobypassrls");
      } finally {
        await adminClient.end();
      }
    }

    // (e) A policy body (USING expression) changed while keeping its name.
    let policyMutated!: Awaited<ReturnType<typeof run>>;
    let policyBodyFailure = false;
    try {
      await client.query(
        "alter policy notifications_select_authenticated on public.notifications using (true)",
      );
      policyMutated = await run(client);
      policyBodyFailure = policyMutated.failures.some((failure) =>
        failure.includes("snapshot:"),
      );
    } finally {
      await client.query(
        "alter policy notifications_select_authenticated on public.notifications using (( select private.can_read_notification(notifications.id) as can_read_notification))",
      );
    }

    // (f) A global default EXECUTE grant on future functions. Exercises the
    // namespace-0 rows; the finally revoke restores the exact baseline row
    // the R4 migration recorded ({postgres=X/postgres}).
    let defaultPrivilegesMutated!: Awaited<ReturnType<typeof run>>;
    let defaultPrivilegesFailure = false;
    let defaultPrivilegesSnapshotFailure = false;
    try {
      await client.query(
        "alter default privileges for role postgres grant execute on functions to authenticated",
      );
      defaultPrivilegesMutated = await run(client);
      defaultPrivilegesFailure = defaultPrivilegesMutated.failures.some(
        (failure) =>
          failure.includes("default") &&
          failure.includes("authenticated") &&
          failure.includes("global"),
      );
      defaultPrivilegesSnapshotFailure = defaultPrivilegesMutated.failures.some(
        (failure) => failure.includes("snapshot:"),
      );
    } finally {
      await client.query(
        "alter default privileges for role postgres revoke execute on functions from authenticated",
      );
    }

    // (g) A schema-scoped default EXECUTE grant to PUBLIC. Exercises the
    // public schema and the OID-0 PUBLIC grantee mapping; the finally revoke
    // restores the exact baseline ACL.
    let publicDefaultMutated!: Awaited<ReturnType<typeof run>>;
    let publicDefaultFailure = false;
    let publicDefaultSnapshotFailure = false;
    try {
      await client.query(
        "alter default privileges for role postgres in schema public grant execute on functions to public",
      );
      publicDefaultMutated = await run(client);
      publicDefaultFailure = publicDefaultMutated.failures.some(
        (failure) =>
          failure.includes("default EXECUTE") &&
          failure.includes("in public") &&
          failure.includes("PUBLIC"),
      );
      publicDefaultSnapshotFailure = publicDefaultMutated.failures.some(
        (failure) => failure.includes("snapshot:"),
      );
    } finally {
      await client.query(
        "alter default privileges for role postgres in schema public revoke execute on functions from public",
      );
    }

    report(mutated.failures);
    report(definerMutated.failures);
    report(publicDefinerMutated.failures);
    report(privateGrantMutated.failures);
    report(storageBucketMutated.failures);
    report(realtimePublicationMutated.failures);
    report(privateIndexMutated.failures);
    report(indexMutated.failures);
    report(fkMutated.failures);
    report(reachabilityMutated.failures);
    report(roleMutated.failures);
    report(policyMutated.failures);
    report(defaultPrivilegesMutated.failures);
    report(publicDefaultMutated.failures);

    const rejected =
      mutated.failures.length > 0 &&
      coverageFailure &&
      grantFailure &&
      definerFailure &&
      publicDefinerFailure &&
      privateGrantFailure &&
      storageBucketFailure &&
      realtimePublicationFailure &&
      privateIndexFailure &&
      indexUniqueFailure &&
      indexSnapshotFailure &&
      fkFailure &&
      extraSchemaFailure &&
      extraTableFailure &&
      reachabilitySnapshotFailure &&
      roleBypassRlsFailure &&
      roleSnapshotFailure &&
      policyBodyFailure &&
      defaultPrivilegesFailure &&
      defaultPrivilegesSnapshotFailure &&
      publicDefaultFailure &&
      publicDefaultSnapshotFailure;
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
