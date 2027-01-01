import { randomUUID } from "node:crypto";
import { createClient } from "@supabase/supabase-js";
import pg from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  createIntegrationAdminClient,
  createIntegrationRun,
  type AuthenticatedTestUser,
} from "@/tests/support/integration-run";
import { requiredEnv } from "@/tests/support/env";
import { expiredLocalJwt } from "@/tests/support/local-supabase";
import {
  demoPersonaEmail,
  updateDemoAuthUserPassword,
} from "@/features/demo/server/auth-users";
import { purgeDemoAssignment } from "@/features/demo/server/purge";
import { seedActiveDemoAssignment } from "./demo-fixtures";

const run = createIntegrationRun("surface");
const admin = createIntegrationAdminClient();
const supabaseUrl = requiredEnv("NEXT_PUBLIC_SUPABASE_URL");
const publishableKey = requiredEnv("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY");
const PNG = new Uint8Array([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d,
]);

let postgres: pg.Client;
let real: AuthenticatedTestUser;
let realOrgId: string;
let realNotificationId: string;
let demoAssignmentId: string | null = null;
let demoOrgId: string;
let demoUserId: string;
let demoAccessToken: string;
let demoNotificationId: string;
let realPendingPath: string;
let demoPendingPath: string;

function headers(token?: string): Record<string, string> {
  return {
    apikey: publishableKey,
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
  };
}

async function rest(
  path: string,
  options: { token?: string; method?: string; body?: unknown } = {},
): Promise<{ status: number; body: unknown }> {
  const response = await fetch(`${supabaseUrl}/rest/v1${path}`, {
    method: options.method ?? "GET",
    headers: {
      ...headers(options.token),
      ...(options.body !== undefined
        ? {
            "Content-Type": "application/json",
            Prefer: "return=representation",
          }
        : {}),
    },
    body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
  });
  const text = await response.text();
  let body: unknown = text;
  try {
    body = text ? JSON.parse(text) : null;
  } catch {
    // leave text
  }
  return { status: response.status, body };
}

async function storageUpload(
  token: string,
  path: string,
  bytes: Uint8Array = PNG,
): Promise<number> {
  const response = await fetch(
    `${supabaseUrl}/storage/v1/object/attachments/${path}`,
    {
      method: "POST",
      headers: {
        ...headers(token),
        "Content-Type": "image/png",
        "x-upsert": "false",
      },
      body: new Blob([Uint8Array.from(bytes).buffer], {
        type: "image/png",
      }),
    },
  );
  return response.status;
}

beforeAll(async () => {
  postgres = new pg.Client({
    connectionString: requiredEnv("DIRECT_DATABASE_URL"),
  });
  await postgres.connect();

  real = await run.createAuthenticatedUser({ key: "surface-real" });
  await postgres.query(
    "insert into public.profiles (id, display_name) values ($1, 'Surface Real')",
    [real.id],
  );
  run.trackProfile(real.id);
  realOrgId = run.uuid();
  const realSlug = run.slug("surface-real");
  run.trackOrganization(realOrgId);
  await postgres.query(
    "insert into public.organizations (id, name, slug) values ($1, 'Surface Real', $2)",
    [realOrgId, realSlug],
  );
  await postgres.query(
    "insert into public.organization_slugs (slug, organization_id) values ($1, $2)",
    [realSlug, realOrgId],
  );
  await postgres.query(
    "insert into public.memberships (organization_id, user_id, role, status) values ($1, $2, 'owner', 'active')",
    [realOrgId, real.id],
  );
  realNotificationId = run.uuid();
  run.track("notifications", realNotificationId);
  await postgres.query(
    `insert into public.notifications
       (id, recipient_user_id, organization_id, ticket_id, type, payload, read_at)
     values ($1, $2, $3, null, 'ticket.assigned', '{}'::jsonb, null)`,
    [realNotificationId, real.id, realOrgId],
  );

  const demo = await seedActiveDemoAssignment(run, "surface-demo");
  demoAssignmentId = demo.assignmentId;
  demoOrgId = demo.organizationId;
  demoUserId = demo.customer.id;
  const demoPassword = await updateDemoAuthUserPassword(demo.customer.id);
  const demoClient = createClient(supabaseUrl, publishableKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
  const demoSignIn = await demoClient.auth.signInWithPassword({
    email: demoPersonaEmail(demo.assignmentId, "customer"),
    password: demoPassword,
  });
  expect(demoSignIn.error).toBeNull();
  demoAccessToken = demoSignIn.data.session!.access_token;
  demoNotificationId = run.uuid();
  run.track("notifications", demoNotificationId);
  await postgres.query(
    `insert into public.notifications
       (id, recipient_user_id, organization_id, ticket_id, type, payload, read_at)
     values ($1, $2, $3, null, 'ticket.assigned', '{}'::jsonb, null)`,
    [demoNotificationId, demoUserId, demoOrgId],
  );

  realPendingPath = run.trackAttachmentPath(run.uuid());
  await postgres.query(
    `insert into public.message_attachments
       (id, organization_id, message_id, uploaded_by, storage_path,
        original_filename, content_type, size_bytes, status)
     values ($1, $2, null, $3, $5, 'a.png', 'image/png', $4, 'pending')`,
    [realPendingPath, realOrgId, real.id, PNG.length, realPendingPath],
  );
  demoPendingPath = run.trackAttachmentPath(run.uuid());
  await postgres.query(
    "alter table public.message_attachments disable trigger message_attachments_enforce_demo_upload",
  );
  try {
    await postgres.query(
      `insert into public.message_attachments
         (id, organization_id, message_id, uploaded_by, storage_path,
          original_filename, content_type, size_bytes, status)
       values ($1, $2, null, $3, $5, 'a.png', 'image/png', $4, 'pending')`,
      [demoPendingPath, demoOrgId, demoUserId, PNG.length, demoPendingPath],
    );
  } finally {
    await postgres.query(
      "alter table public.message_attachments enable trigger message_attachments_enforce_demo_upload",
    );
  }
});

afterAll(async () => {
  try {
    if (demoAssignmentId) {
      try {
        await purgeDemoAssignment(demoAssignmentId);
      } catch {
        // best effort
      }
      await postgres.query(
        "delete from private.demo_assignments where id = $1",
        [demoAssignmentId],
      );
    }
  } finally {
    await postgres.end();
    await run.cleanup({ admin, db: undefined });
  }
});

describe("local PostgREST/Storage surface with real publishable/anon/authenticated roles", () => {
  it("denies anon and non-granted authenticated table CRUD while exposing notifications RLS", async () => {
    const anon = await rest("/notifications?select=id");
    expect([401, 403]).toContain(anon.status);

    // Only notifications has an authenticated grant; every other public table
    // remains non-exposed through PostgREST.
    for (const table of [
      "organizations",
      "memberships",
      "profiles",
      "tickets",
    ]) {
      const denied = await rest(`/${table}?select=*&limit=1`, {
        token: real.accessToken,
      });
      expect(denied.status, `${table} is not granted to authenticated`).toBe(
        403,
      );
    }

    const noInsert = await rest("/notifications", {
      token: real.accessToken,
      method: "POST",
      body: {
        recipient_user_id: real.id,
        organization_id: realOrgId,
        type: "x",
        payload: {},
      },
    });
    expect([401, 403]).toContain(noInsert.status);

    const realRows = await rest("/notifications?select=id", {
      token: real.accessToken,
    });
    expect(realRows.status).toBe(200);
    const realIds = (realRows.body as Array<{ id: string }>).map(
      (row) => row.id,
    );
    expect(realIds).toContain(realNotificationId);
    expect(realIds).not.toContain(demoNotificationId);

    const demoRows = await rest("/notifications?select=id", {
      token: demoAccessToken,
    });
    expect(demoRows.status).toBe(200);
    const demoIds = (demoRows.body as Array<{ id: string }>).map(
      (row) => row.id,
    );
    expect(demoIds).toContain(demoNotificationId);
    expect(demoIds).not.toContain(realNotificationId);

    // Expired demo/real tokens fail at the gateway before RLS.
    expect(
      (
        await rest("/notifications?select=id", {
          token: expiredLocalJwt(demoUserId),
        })
      ).status,
    ).toBe(401);
  });

  it("does not expose the private schema or private RPCs through PostgREST", async () => {
    for (const path of [
      "/private.demo_assignments?select=id",
      "/rpc/demo_current_identity",
      "/rpc/demo_identity_status",
      "/rpc/demo_claim_slot",
    ]) {
      const response = await rest(path, { token: real.accessToken });
      expect(response.status, `${path} is not exposed`).toBe(404);
    }
    const exec = await postgres.query<{
      auth_demo_current: boolean;
      auth_demo_list: boolean;
      anon_private: boolean;
      auth_can_read_notification: boolean;
    }>(
      `select has_function_privilege('authenticated', 'private.demo_current_identity()', 'execute') as auth_demo_current,
              has_function_privilege('authenticated', 'private.demo_list_due_assignments(integer)', 'execute') as auth_demo_list,
              has_function_privilege('anon', 'private.can_read_notification(uuid)', 'execute') as anon_private,
              has_function_privilege('authenticated', 'private.can_read_notification(uuid)', 'execute') as auth_can_read_notification`,
    );
    expect(exec.rows[0]).toEqual({
      auth_demo_current: false,
      auth_demo_list: false,
      anon_private: false,
      auth_can_read_notification: true,
    });
  });

  it("enforces Storage attachment policies for real and demo identities", async () => {
    // Real pending reservation uploads directly with the user's JWT.
    expect(await storageUpload(real.accessToken, realPendingPath)).toBe(200);

    // Demo uploads are denied even with a pending reservation and demo JWT.
    const demoAttempt = await storageUpload(demoAccessToken, demoPendingPath);
    expect([400, 403]).toContain(demoAttempt);

    // Random unreserved paths are denied for both identities and anon.
    expect(
      await storageUpload(real.accessToken, randomUUID()),
    ).toBeGreaterThanOrEqual(400);
    expect(
      await storageUpload(demoAccessToken, randomUUID()),
    ).toBeGreaterThanOrEqual(400);
    expect(
      await storageUpload(publishableKey, randomUUID()),
    ).toBeGreaterThanOrEqual(400);

    const realObjects = await admin.storage
      .from("attachments")
      .list("", { search: realPendingPath });
    expect(realObjects.error).toBeNull();
    expect(
      realObjects.data?.some((entry) => entry.name === realPendingPath),
    ).toBe(true);

    const demoObjects = await admin.storage
      .from("attachments")
      .list("", { search: demoPendingPath });
    expect(demoObjects.error).toBeNull();
    expect(demoObjects.data ?? []).toEqual([]);

    const buckets = await postgres.query<{ id: string; public: boolean }>(
      "select id, public from storage.buckets where id in ('attachments', 'avatars')",
    );
    expect(buckets.rows).toHaveLength(2);
    expect(buckets.rows.every((row) => row.public === false)).toBe(true);
  });

  it("exposes only the broadcast Realtime policy for authenticated; notification delivery remains RLS-scoped", async () => {
    const policy = await postgres.query<{ qual: string; roles: string[] }>(
      `select pg_get_expr(polqual, polrelid) as qual,
              (select array_agg(rolname::text)
                 from pg_roles
                where oid = any(polroles::oid[])) as roles
         from pg_policy
        where polrelid = 'realtime.messages'::regclass`,
    );
    expect(policy.rows).toHaveLength(1);
    expect(policy.rows[0]!.roles).toEqual(["authenticated"]);
    // Broadcast-only and topic must be scoped to the caller's own notifications
    // topic (`notifications-<uid>-...`); presence is not readable.
    expect(policy.rows[0]!.qual).toContain("extension = 'broadcast'");
    expect(policy.rows[0]!.qual).toContain("starts_with(topic");
    expect(policy.rows[0]!.qual).toContain("auth.uid()");
    expect(policy.rows[0]!.qual).not.toContain("presence");
    const privileges = await postgres.query<{ select_ok: boolean }>(
      `select has_table_privilege('authenticated', 'realtime.messages', 'select') as select_ok`,
    );
    expect(privileges.rows[0]).toEqual({ select_ok: true });
    const insertPolicies = await postgres.query<{ count: number }>(
      `select count(*)::int as count
         from pg_policies
        where schemaname = 'realtime' and tablename = 'messages' and cmd = 'INSERT'`,
    );
    expect(insertPolicies.rows[0]?.count).toBe(0);

    // Postgres Changes delivery for notifications uses the notifications
    // SELECT policy: verified through PostgREST above for real and demo JWTs.
    const publication = await postgres.query<{ tablename: string }>(
      `select tablename from pg_publication_tables
        where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'notifications'`,
    );
    expect(publication.rows).toEqual([{ tablename: "notifications" }]);
  });
});
