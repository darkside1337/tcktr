import { readFileSync } from "node:fs";
import { randomUUID } from "node:crypto";
import { sql } from "drizzle-orm";
import { createClient } from "@supabase/supabase-js";
import pg from "pg";
import {
  afterAll,
  afterEach,
  beforeAll,
  describe,
  expect,
  it,
  vi,
} from "vitest";
import {
  createIntegrationAdminClient,
  createIntegrationRun,
} from "@/tests/support/integration-run";
import { requiredEnv } from "@/tests/support/env";
import { claimsFor } from "@/tests/support/attachments";
import { withUserTransaction } from "@/lib/db/with-user-transaction";
import { GET as cronGet } from "@/app/api/cron/demo/route";
import {
  beginDemoPurge,
  purgeDemoDomain,
  retireDemoAssignment,
  runDemoPurgePreflight,
} from "@/features/demo/server/assignments";
import { purgeDemoAssignment } from "@/features/demo/server/purge";
import { updateDemoAuthUserPassword } from "@/features/demo/server/auth-users";
import {
  seedActiveDemoAssignment,
  withDemoFixtureTriggersDisabled,
} from "./demo-fixtures";
import {
  assignmentByTokenHash,
  baselineAssignmentIds,
  countDemoAuthUsers,
  demoAuthUsersForAssignment,
  purgeAndDeleteNewAssignments,
} from "./service-helpers";

const run = createIntegrationRun("demo-purge-safety");
const admin = createIntegrationAdminClient();
const storageUrl = `${requiredEnv("NEXT_PUBLIC_SUPABASE_URL")}/storage/v1`;
const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

let postgres: pg.Client;
let baseline: Set<string>;
const originalDemoEnabled = process.env.DEMO_ENABLED;
const originalCronSecret = process.env.CRON_SECRET;

async function objectExists(bucket: string, path: string): Promise<boolean> {
  const result = await admin.storage.from(bucket).download(path);
  return !result.error && !!result.data;
}

async function uploadAttachmentFixture(path: string): Promise<void> {
  const uploaded = await admin.storage
    .from("attachments")
    .upload(path, PNG, { contentType: "image/png", upsert: false });
  expect(uploaded.error).toBeNull();
  run.trackAttachmentPath(path);
}

async function signIn(email: string, password: string): Promise<string> {
  const client = createClient(
    requiredEnv("NEXT_PUBLIC_SUPABASE_URL"),
    requiredEnv("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY"),
    { auth: { persistSession: false, autoRefreshToken: false } },
  );
  const result = await client.auth.signInWithPassword({ email, password });
  expect(result.error).toBeNull();
  return result.data.session!.access_token;
}

async function directStorageUpload(
  token: string,
  path: string,
): Promise<Response> {
  return fetch(`${storageUrl}/object/attachments/${path}`, {
    method: "POST",
    headers: {
      apikey: requiredEnv("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY"),
      authorization: `Bearer ${token}`,
      "content-type": "image/png",
    },
    body: PNG,
  });
}

async function createDemoAttachmentFixture(seeded: {
  assignmentId: string;
  organizationId: string;
  tokenHash: string;
  ipHash: string;
  organizationSlug: string;
  idleExpiresAt: string;
  expiresAt: string;
  customer: { id: string; email: string };
  agent: { id: string; email: string };
  owner: { id: string; email: string };
}) {
  const path = run.uuid();
  await withDemoFixtureTriggersDisabled(postgres, () =>
    postgres.query(
      `insert into public.message_attachments
         (id, organization_id, uploaded_by, storage_path, original_filename,
          content_type, size_bytes, status)
       values ($1, $2, $3, $4, 'probe.png', 'image/png', 10, 'pending')`,
      [path, seeded.organizationId, seeded.customer.id, path],
    ),
  );
  await uploadAttachmentFixture(path);
  return path;
}

async function createDecoyOrganization(label: string) {
  const owner = await run.createConfirmedUser(`${label}-owner`);
  await postgres.query(
    "insert into public.profiles (id, display_name) values ($1, $2)",
    [owner.id, `${label} owner`],
  );
  run.trackProfile(owner.id);
  const orgId = run.uuid();
  const slug = run.slug(label);
  run.trackOrganization(orgId);
  await postgres.query(
    "insert into public.organizations (id, name, slug) values ($1, $2, $3)",
    [orgId, `Decoy ${label}`, slug],
  );
  await postgres.query(
    "insert into public.organization_slugs (slug, organization_id) values ($1, $2)",
    [slug, orgId],
  );
  await postgres.query(
    `insert into public.memberships (organization_id, user_id, role, status)
     values ($1, $2, 'owner', 'active')`,
    [orgId, owner.id],
  );
  return { orgId, owner };
}

beforeAll(async () => {
  postgres = new pg.Client({
    connectionString: requiredEnv("DIRECT_DATABASE_URL"),
  });
  await postgres.connect();
  baseline = await baselineAssignmentIds(postgres);
});

afterEach(async () => {
  if (originalDemoEnabled === undefined) {
    delete process.env.DEMO_ENABLED;
  } else {
    process.env.DEMO_ENABLED = originalDemoEnabled;
  }
  if (originalCronSecret === undefined) {
    delete process.env.CRON_SECRET;
  } else {
    process.env.CRON_SECRET = originalCronSecret;
  }
  vi.restoreAllMocks();
  await purgeAndDeleteNewAssignments(postgres, baseline, (id) =>
    purgeDemoAssignment(id),
  );
});

afterAll(async () => {
  try {
    await purgeAndDeleteNewAssignments(postgres, baseline, (id) =>
      purgeDemoAssignment(id),
    );
  } finally {
    await run.cleanup({ db: postgres });
    await postgres?.end();
  }
});

describe("demo purge preflight safety", () => {
  it("runs preflight before Auth/domain/Storage deletion, surfaces structured failure, retries and preserves decoys", async () => {
    const seeded = await seedActiveDemoAssignment(run, "preflight-fail");
    const avatarPath = `${seeded.customer.id}/${randomUUID()}`;
    const avatarUpload = await admin.storage
      .from("avatars")
      .upload(avatarPath, PNG, { contentType: "image/png", upsert: false });
    expect(avatarUpload.error).toBeNull();
    run.trackAvatarPath(avatarPath);
    await withDemoFixtureTriggersDisabled(postgres, () =>
      postgres.query(
        "update public.profiles set avatar_path = $1 where id = $2",
        [avatarPath, seeded.customer.id],
      ),
    );
    const attachmentPath = await createDemoAttachmentFixture(seeded);
    const decoy = await createDecoyOrganization("preflight-decoy");

    const intruder = await run.createConfirmedUser("unexpected-real-member");
    await postgres.query(
      "insert into public.profiles (id, display_name) values ($1, 'Unexpected Real')",
      [intruder.id],
    );
    run.trackProfile(intruder.id);
    await postgres.query(
      "alter table public.memberships disable trigger memberships_enforce_demo_scope",
    );
    try {
      await postgres.query(
        `insert into public.memberships (organization_id, user_id, role, status)
         values ($1, $2, 'agent', 'active')`,
        [seeded.organizationId, intruder.id],
      );
    } finally {
      await postgres.query(
        "alter table public.memberships enable trigger memberships_enforce_demo_scope",
      );
    }

    const errorLog = vi.spyOn(console, "error").mockImplementation(() => {});
    const outcome = await purgeDemoAssignment(seeded.assignmentId);
    expect(outcome.status).toBe("preflight_failed");
    if (outcome.status === "preflight_failed") {
      expect(outcome.state).toBe("purging");
      expect(outcome.failedChecks).toContain("unexpected_org_membership");
      expect(JSON.stringify(outcome.unexpected)).toContain(intruder.id);
    }
    expect(errorLog).toHaveBeenCalled();
    const logged = String(errorLog.mock.calls[0]?.[0] ?? "");
    expect(logged).toContain(seeded.assignmentId);
    expect(logged).toContain("unexpected_org_membership");
    expect(logged).toContain(intruder.id);

    for (const persona of [seeded.customer, seeded.agent, seeded.owner]) {
      const still = await admin.auth.admin.getUserById(persona.id);
      expect(still.error).toBeNull();
      expect(still.data.user?.id).toBe(persona.id);
    }
    const orgStill = await postgres.query<{ total: number }>(
      "select count(*)::int as total from public.organizations where id = $1",
      [seeded.organizationId],
    );
    expect(orgStill.rows[0]?.total).toBe(1);
    const ticketsStill = await postgres.query<{ total: number }>(
      "select count(*)::int as total from public.tickets where organization_id = $1",
      [seeded.organizationId],
    );
    expect(ticketsStill.rows[0]?.total).toBe(10);
    expect(await objectExists("attachments", attachmentPath)).toBe(true);
    expect(await objectExists("avatars", avatarPath)).toBe(true);
    const stored = await postgres.query<{
      state: string;
      purge_preflight_passed_at: Date | null;
      purge_preflight_failed_at: Date | null;
    }>(
      `select state, purge_preflight_passed_at, purge_preflight_failed_at
         from private.demo_assignments where id = $1`,
      [seeded.assignmentId],
    );
    expect(stored.rows[0]).toMatchObject({
      state: "purging",
      purge_preflight_passed_at: null,
    });
    expect(stored.rows[0]?.purge_preflight_failed_at).not.toBeNull();
    await expect(purgeDemoDomain(seeded.assignmentId)).rejects.toThrow();
    const retryFailure = await purgeDemoAssignment(seeded.assignmentId);
    expect(retryFailure.status).toBe("preflight_failed");
    expect(await objectExists("attachments", attachmentPath)).toBe(true);
    expect(await objectExists("avatars", avatarPath)).toBe(true);
    expect(
      (await admin.auth.admin.getUserById(seeded.owner.id)).error,
    ).toBeNull();

    await postgres.query(
      "delete from public.memberships where organization_id = $1 and user_id = $2",
      [seeded.organizationId, intruder.id],
    );
    const remediated = await purgeDemoAssignment(seeded.assignmentId);
    expect(remediated.status).toBe("purged");
    if (remediated.status !== "preflight_failed") {
      expect(remediated.state).toBe("purged");
    }
    expect(await objectExists("attachments", attachmentPath)).toBe(false);
    expect(await objectExists("avatars", avatarPath)).toBe(false);
    expect(
      await demoAuthUsersForAssignment(postgres, seeded.assignmentId),
    ).toEqual([]);
    const orgGone = await postgres.query<{ total: number }>(
      "select count(*)::int as total from public.organizations where id = $1",
      [seeded.organizationId],
    );
    expect(orgGone.rows[0]?.total).toBe(0);
    const decoyStill = await postgres.query<{ total: number }>(
      "select count(*)::int as total from public.organizations where id = $1",
      [decoy.orgId],
    );
    expect(decoyStill.rows[0]?.total).toBe(1);
    const mapping = await postgres.query<{
      state: string;
      customer_user_id: string | null;
      agent_user_id: string | null;
      owner_user_id: string | null;
    }>(
      `select state, customer_user_id, agent_user_id, owner_user_id
         from private.demo_assignments where id = $1`,
      [seeded.assignmentId],
    );
    expect(mapping.rows[0]).toEqual({
      state: "purged",
      customer_user_id: seeded.customer.id,
      agent_user_id: seeded.agent.id,
      owner_user_id: seeded.owner.id,
    });
    const idempotent = await purgeDemoAssignment(seeded.assignmentId);
    expect(idempotent.status).not.toBe("preflight_failed");
  });

  it("aborts on persona-owned rows in another organisation and leaves the decoy untouched", async () => {
    const seeded = await seedActiveDemoAssignment(run, "foreign-row");
    const decoy = await createDecoyOrganization("foreign-decoy");
    const decoyCustomer = await run.createConfirmedUser(
      "foreign-decoy-customer",
    );
    await postgres.query(
      "insert into public.profiles (id, display_name) values ($1, 'Decoy Customer')",
      [decoyCustomer.id],
    );
    run.trackProfile(decoyCustomer.id);
    await postgres.query(
      `insert into public.memberships (organization_id, user_id, role, status)
       values ($1, $2, 'customer', 'active')`,
      [decoy.orgId, decoyCustomer.id],
    );
    const decoyTicket = await postgres.query<{ id: string }>(
      `insert into public.tickets
         (organization_id, customer_user_id, subject, status, priority, version)
       values ($1, $2, 'Decoy ticket', 'open', 'normal', 1)
       returning id`,
      [decoy.orgId, decoyCustomer.id],
    );
    // Fixture rows owned by demo personas but attached to the decoy org.
    const foreignNotification = await postgres.query<{ id: string }>(
      `insert into public.notifications
         (organization_id, recipient_user_id, type, payload)
       values ($1, $2, 'ticket.reply_public_staff', '{}'::jsonb)
       returning id`,
      [decoy.orgId, seeded.customer.id],
    );
    const foreignAttachmentId = run.uuid();
    const foreignAttachment = await postgres.query<{ id: string }>(
      `insert into public.message_attachments
         (id, organization_id, uploaded_by, storage_path, original_filename,
          content_type, size_bytes, status)
       values ($1, $2, $3, $4, 'foreign.png', 'image/png', 10, 'pending')
       returning id`,
      [
        foreignAttachmentId,
        decoy.orgId,
        seeded.customer.id,
        foreignAttachmentId,
      ],
    );
    const foreignAudit = await postgres.query<{ id: string }>(
      `insert into public.audit_events
         (organization_id, actor_user_id, actor_type, entity_type, entity_id,
          event_type, payload)
       values ($1, $2, 'user', 'organization', $1, 'organization.created',
               '{}'::jsonb)
       returning id`,
      [decoy.orgId, seeded.customer.id],
    );
    const attachmentPath = await createDemoAttachmentFixture(seeded);

    const outcome = await purgeDemoAssignment(seeded.assignmentId);
    expect(outcome.status).toBe("preflight_failed");
    if (outcome.status === "preflight_failed") {
      expect(outcome.failedChecks).toContain("persona_foreign_notification");
      expect(outcome.failedChecks).toContain("persona_foreign_attachment");
      expect(outcome.failedChecks).toContain("persona_foreign_audit");
      expect(JSON.stringify(outcome.unexpected)).toContain(decoy.orgId);
    }
    for (const persona of [seeded.customer, seeded.agent, seeded.owner]) {
      expect((await admin.auth.admin.getUserById(persona.id)).error).toBeNull();
    }
    const demoOrgStill = await postgres.query<{ total: number }>(
      "select count(*)::int as total from public.organizations where id = $1",
      [seeded.organizationId],
    );
    expect(demoOrgStill.rows[0]?.total).toBe(1);
    expect(await objectExists("attachments", attachmentPath)).toBe(true);
    const decoyStill = await postgres.query<{ total: number }>(
      "select count(*)::int as total from public.organizations where id = $1",
      [decoy.orgId],
    );
    expect(decoyStill.rows[0]?.total).toBe(1);
    const decoyTickets = await postgres.query<{ total: number }>(
      "select count(*)::int as total from public.tickets where id = $1",
      [decoyTicket.rows[0]!.id],
    );
    expect(decoyTickets.rows[0]?.total).toBe(1);
    const foreignRows = await postgres.query<{
      notifications: number;
      attachments: number;
      audits: number;
    }>(
      `select
         (select count(*)::int from public.notifications where id = $1) as notifications,
         (select count(*)::int from public.message_attachments where id = $2) as attachments,
         (select count(*)::int from public.audit_events where id = $3) as audits`,
      [
        foreignNotification.rows[0]!.id,
        foreignAttachment.rows[0]!.id,
        foreignAudit.rows[0]!.id,
      ],
    );
    expect(foreignRows.rows[0]).toEqual({
      notifications: 1,
      attachments: 1,
      audits: 1,
    });

    const source = await postgres.query<{ src: string }>(
      "select prosrc as src from pg_proc where oid = 'private.demo_purge_domain(uuid)'::regprocedure",
    );
    expect(source.rows[0]?.src).not.toMatch(/organization_id\s*=\s*any/i);
    expect(source.rows[0]?.src).not.toMatch(
      /or\s+\w+\.(recipient_user_id|actor_user_id|uploaded_by|author_user_id|invited_by|customer_user_id|assignee_user_id|user_id)\s*=\s*any/i,
    );

    // Remove the unexpected relationships and retry to complete idempotently.
    await postgres.query("delete from public.notifications where id = $1", [
      foreignNotification.rows[0]!.id,
    ]);
    await postgres.query(
      "delete from public.message_attachments where id = $1",
      [foreignAttachment.rows[0]!.id],
    );
    await postgres.query(
      "alter table public.audit_events disable trigger audit_events_append_only",
    );
    try {
      await postgres.query("delete from public.audit_events where id = $1", [
        foreignAudit.rows[0]!.id,
      ]);
    } finally {
      await postgres.query(
        "alter table public.audit_events enable trigger audit_events_append_only",
      );
    }
    const retried = await purgeDemoAssignment(seeded.assignmentId);
    expect(retried.status).toBe("purged");
    const decoyAfter = await postgres.query<{ total: number }>(
      "select count(*)::int as total from public.organizations where id = $1",
      [decoy.orgId],
    );
    expect(decoyAfter.rows[0]?.total).toBe(1);
    const decoyTicketAfter = await postgres.query<{ total: number }>(
      "select count(*)::int as total from public.tickets where id = $1",
      [decoyTicket.rows[0]!.id],
    );
    expect(decoyTicketAfter.rows[0]?.total).toBe(1);
  });

  it("tolerates missing resources on retry and denies stale demo JWTs while purging and purged", async () => {
    const seeded = await seedActiveDemoAssignment(run, "missing-retry");
    const attachmentPath = await createDemoAttachmentFixture(seeded);
    const password = await updateDemoAuthUserPassword(seeded.customer.id);
    const token = await signIn(
      `demo-${seeded.assignmentId}-customer@demo.invalid`,
      password,
    );

    const retired = await retireDemoAssignment(seeded.tokenHash);
    expect(retired?.state).toBe("purging");
    const purgingOrgs = await withUserTransaction(
      claimsFor(seeded.customer.id),
      (tx) => tx.execute(sql`select id from public.organizations`, "objects"),
    );
    expect(purgingOrgs).toEqual([]);
    const purgingIdentity = await withUserTransaction(
      claimsFor(seeded.customer.id),
      (tx) =>
        tx.execute<{ status: string }>(
          sql`select status from private.demo_current_identity()`,
          "objects",
        ),
    );
    expect(purgingIdentity[0]?.status).toBe("revoked_demo");
    const purgingUpload = await directStorageUpload(token, randomUUID());
    expect(purgingUpload.ok).toBe(false);

    const snapshot = await beginDemoPurge(seeded.assignmentId);
    expect(snapshot.attachmentPaths).toEqual([attachmentPath]);
    const preflight = await runDemoPurgePreflight(seeded.assignmentId);
    expect(preflight.ok).toBe(true);

    // Simulate a partially completed earlier purge: missing Auth user, missing
    // storage object and a missing domain row are tolerated on retry.
    const ownerDelete = await admin.auth.admin.deleteUser(seeded.owner.id);
    expect(ownerDelete.error).toBeNull();
    await admin.storage.from("attachments").remove([attachmentPath]);
    expect(await objectExists("attachments", attachmentPath)).toBe(false);

    const outcome = await purgeDemoAssignment(seeded.assignmentId);
    expect(outcome.status).toBe("purged");
    expect(await countDemoAuthUsers(postgres, seeded.assignmentId)).toBe(0);
    const assignment = await postgres.query<{
      state: string;
      customer_user_id: string | null;
      owner_user_id: string | null;
    }>(
      "select state, customer_user_id, owner_user_id from private.demo_assignments where id = $1",
      [seeded.assignmentId],
    );
    expect(assignment.rows[0]).toEqual({
      state: "purged",
      customer_user_id: seeded.customer.id,
      owner_user_id: seeded.owner.id,
    });
    const purgedOrgs = await withUserTransaction(
      claimsFor(seeded.customer.id),
      (tx) => tx.execute(sql`select id from public.organizations`, "objects"),
    );
    expect(purgedOrgs).toEqual([]);
    const purgedUpload = await directStorageUpload(token, randomUUID());
    expect(purgedUpload.ok).toBe(false);
    const repeated = await purgeDemoAssignment(seeded.assignmentId);
    expect(repeated.status).not.toBe("preflight_failed");
  });

  it("reconciles a late in-flight UUID attachment object during grace without touching unrelated objects, even with demo disabled", async () => {
    const seeded = await seedActiveDemoAssignment(run, "grace");
    const attachmentPath = await createDemoAttachmentFixture(seeded);
    const unrelatedPath = run.uuid();
    await uploadAttachmentFixture(unrelatedPath);

    const first = await purgeDemoAssignment(seeded.assignmentId);
    expect(first.status).toBe("purged");
    expect(await objectExists("attachments", attachmentPath)).toBe(false);
    expect(await objectExists("attachments", unrelatedPath)).toBe(true);
    const afterComplete = await postgres.query<{
      state: string;
      purge_attachment_paths: string[];
      storage_reconciled_at: Date | null;
      storage_reconcile_until: Date | null;
    }>(
      `select state, purge_attachment_paths, storage_reconciled_at,
              storage_reconcile_until
         from private.demo_assignments where id = $1`,
      [seeded.assignmentId],
    );
    expect(afterComplete.rows[0]?.state).toBe("purged");
    expect(afterComplete.rows[0]?.purge_attachment_paths).toEqual([
      attachmentPath,
    ]);
    expect(afterComplete.rows[0]?.storage_reconciled_at).toBeNull();
    expect(afterComplete.rows[0]?.storage_reconcile_until).not.toBeNull();

    // A Storage PUT that was already in flight lands after completion.
    const lateUpload = await admin.storage
      .from("attachments")
      .upload(attachmentPath, PNG, {
        contentType: "image/png",
        upsert: false,
      });
    expect(lateUpload.error).toBeNull();
    expect(await objectExists("attachments", attachmentPath)).toBe(true);

    process.env.DEMO_ENABLED = "0";
    process.env.CRON_SECRET = "grace-cron-secret";
    const cronDuringGrace = await cronGet(
      new Request("http://localhost:3000/api/cron/demo", {
        headers: { authorization: "Bearer grace-cron-secret" },
      }),
    );
    expect(cronDuringGrace.status).toBe(200);
    const graceSummary = (await cronDuringGrace.json()) as Record<
      string,
      number
    >;
    expect(graceSummary.failed).toBe(0);
    expect(graceSummary.due).toBeGreaterThanOrEqual(1);
    expect(await objectExists("attachments", attachmentPath)).toBe(false);
    expect(await objectExists("attachments", unrelatedPath)).toBe(true);
    const midGrace = await postgres.query<{
      storage_reconciled_at: Date | null;
    }>(
      "select storage_reconciled_at from private.demo_assignments where id = $1",
      [seeded.assignmentId],
    );
    expect(midGrace.rows[0]?.storage_reconciled_at).toBeNull();

    // Another late PUT during the grace window is removed by the next pass.
    const lateAgain = await admin.storage
      .from("attachments")
      .upload(attachmentPath, PNG, {
        contentType: "image/png",
        upsert: false,
      });
    expect(lateAgain.error).toBeNull();
    await postgres.query(
      "update private.demo_assignments set storage_reconcile_until = now() - interval '1 minute' where id = $1",
      [seeded.assignmentId],
    );
    const finalCron = await cronGet(
      new Request("http://localhost:3000/api/cron/demo", {
        headers: { authorization: "Bearer grace-cron-secret" },
      }),
    );
    expect(finalCron.status).toBe(200);
    const finalSummary = (await finalCron.json()) as Record<string, number>;
    expect(finalSummary.failed).toBe(0);
    expect(await objectExists("attachments", attachmentPath)).toBe(false);
    expect(await objectExists("attachments", unrelatedPath)).toBe(true);
    const reconciled = await postgres.query<{
      storage_reconciled_at: Date | null;
    }>(
      "select storage_reconciled_at from private.demo_assignments where id = $1",
      [seeded.assignmentId],
    );
    expect(reconciled.rows[0]?.storage_reconciled_at).not.toBeNull();
    const doneCron = await cronGet(
      new Request("http://localhost:3000/api/cron/demo", {
        headers: { authorization: "Bearer grace-cron-secret" },
      }),
    );
    expect(doneCron.status).toBe(200);
    await expect(doneCron.json()).resolves.toEqual({
      reaped: 0,
      due: 0,
      purged: 0,
      failed: 0,
    });

    const purgeSource = readFileSync("features/demo/server/purge.ts", "utf8");
    expect(purgeSource).not.toContain("createStorageAdmin");
    expect(purgeSource).not.toContain("listPage");
    expect(purgeSource).not.toContain("findDemoAuthUsersForAssignment");
    expect(purgeSource).not.toContain("lookupAuthUsersByEmail");
  });
});
