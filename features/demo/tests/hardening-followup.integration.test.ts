import { createHash, randomUUID } from "node:crypto";
import { sql } from "drizzle-orm";
import { createClient } from "@supabase/supabase-js";
import pg from "pg";
import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
import {
  createIntegrationAdminClient,
  createIntegrationRun,
} from "@/tests/support/integration-run";
import { requiredEnv } from "@/tests/support/env";
import { claimsFor, errorMessage, sqlState } from "@/tests/support/attachments";
import { withUserTransaction } from "@/lib/db/with-user-transaction";
import {
  claimDemoSlot,
  completeDemoPurge,
  finishDemoStorageReconciliation,
  listDueDemoAssignments,
  registerDemoPersonaIdentity,
  retireDemoAssignment,
} from "@/features/demo/server/assignments";
import { purgeDemoAssignment } from "@/features/demo/server/purge";
import { updateDemoAuthUserPassword } from "@/features/demo/server/auth-users";
import {
  seedActiveDemoAssignment,
  withDemoFixtureTriggersDisabled,
} from "./demo-fixtures";
import {
  baselineAssignmentIds,
  purgeAndDeleteNewAssignments,
} from "./service-helpers";

const run = createIntegrationRun("demo-hardening-followup");
const admin = createIntegrationAdminClient();
const storageUrl = `${requiredEnv("NEXT_PUBLIC_SUPABASE_URL")}/storage/v1`;
const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

let postgres: pg.Client;
let baseline: Set<string>;

function sha256(value: string): string {
  return createHash("sha256").update(value).digest("hex");
}

async function createAuthUser(input: {
  label: string;
  appMetadata?: Record<string, unknown>;
}) {
  const email = `hardening-${run.id}-${input.label}-${randomUUID()}@example.test`;
  const password = `E2e!${randomUUID()}`;
  const created = await admin.auth.admin.createUser({
    email,
    password,
    email_confirm: true,
    ...(input.appMetadata ? { app_metadata: input.appMetadata } : {}),
  });
  expect(created.error).toBeNull();
  const id = created.data.user!.id;
  run.trackAuthUser(id);
  await postgres.query(
    "insert into public.profiles (id, display_name) values ($1, $2)",
    [id, input.label],
  );
  run.trackProfile(id);
  return { id, email, password };
}

async function createRealOrganization(label: string) {
  const orgId = run.uuid();
  const slug = run.slug(label);
  run.trackOrganization(orgId);
  await postgres.query(
    "insert into public.organizations (id, name, slug) values ($1, $2, $3)",
    [orgId, `Org ${label}`, slug],
  );
  await postgres.query(
    "insert into public.organization_slugs (slug, organization_id) values ($1, $2)",
    [slug, orgId],
  );
  return orgId;
}

async function insertMembershipFixture(
  organizationId: string,
  userId: string,
  role = "customer",
): Promise<void> {
  await postgres.query(
    "alter table public.memberships disable trigger memberships_enforce_demo_scope",
  );
  try {
    await postgres.query(
      `insert into public.memberships (organization_id, user_id, role, status)
       values ($1, $2, $3, 'active')`,
      [organizationId, userId, role],
    );
  } finally {
    await postgres.query(
      "alter table public.memberships enable trigger memberships_enforce_demo_scope",
    );
  }
}

async function insertPendingAttachment(input: {
  organizationId: string;
  uploadedBy: string;
}): Promise<{ id: string; status: string }> {
  const id = run.uuid();
  await postgres.query(
    `insert into public.message_attachments
       (id, organization_id, uploaded_by, storage_path, original_filename,
        content_type, size_bytes, status)
     values ($1, $2, $3, $4, 'probe.png', 'image/png', 10, 'pending')`,
    [id, input.organizationId, input.uploadedBy, id],
  );
  return { id, status: "pending" };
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

async function currentIdentity(userId: string) {
  const rows = await withUserTransaction(claimsFor(userId), (tx) =>
    tx.execute<Record<string, unknown>>(
      sql`select status, assignment_id, organization_id, organization_slug,
                 persona, assignment_state, idle_expires_at, expires_at
            from private.demo_current_identity()`,
      "objects",
    ),
  );
  return rows[0]!;
}

beforeAll(async () => {
  postgres = new pg.Client({
    connectionString: requiredEnv("DIRECT_DATABASE_URL"),
  });
  await postgres.connect();
  baseline = await baselineAssignmentIds(postgres);
});

afterEach(async () => {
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

describe("H1 bounded legacy purged reconciliation", () => {
  it("does not list null-until legacy purged rows forever and repairs them on complete/finish", async () => {
    const legacy = await claimDemoSlot({
      tokenHash: sha256(`h1:${randomUUID()}`),
      ipHash: sha256(`h1-ip:${randomUUID()}`),
    });
    await postgres.query(
      `update private.demo_assignments
          set state = 'purged',
              purged_at = now() - interval '10 days',
              created_at = now() - interval '11 days',
              purging_started_at = now() - interval '11 days',
              snapshot_captured = true,
              domain_purged_at = now() - interval '10 days',
              storage_reconcile_until = null,
              storage_reconciled_at = null,
              purge_organizations = '[]'::jsonb,
              purge_attachment_paths = '[]'::jsonb,
              purge_avatar_paths = '[]'::jsonb
        where id = $1`,
      [legacy.assignmentId],
    );
    const other = await claimDemoSlot({
      tokenHash: sha256(`h1-other:${randomUUID()}`),
      ipHash: sha256(`h1-other-ip:${randomUUID()}`),
    });
    await postgres.query(
      `update private.demo_assignments
          set created_at = now() - interval '6 minutes'
        where id = $1`,
      [other.assignmentId],
    );

    const due = await listDueDemoAssignments(100);
    expect(
      due.find((entry) => entry.assignmentId === legacy.assignmentId),
    ).toBeUndefined();
    const dueLimited = await listDueDemoAssignments(1);
    expect(dueLimited).toHaveLength(1);
    expect(dueLimited[0]?.assignmentId).toBe(other.assignmentId);

    const finished = await finishDemoStorageReconciliation(legacy.assignmentId);
    expect(finished.storageReconcileUntil).not.toBeNull();
    expect(finished.storageReconciledAt).not.toBeNull();
    expect(finished.state).toBe("purged");

    const completeLegacy = await claimDemoSlot({
      tokenHash: sha256(`h1-complete:${randomUUID()}`),
      ipHash: sha256(`h1-complete-ip:${randomUUID()}`),
    });
    await postgres.query(
      `update private.demo_assignments
          set state = 'purged',
              purged_at = null,
              snapshot_captured = true,
              domain_purged_at = now() - interval '1 day',
              storage_reconcile_until = null,
              storage_reconciled_at = null,
              purge_organizations = '[]'::jsonb,
              purge_attachment_paths = '[]'::jsonb,
              purge_avatar_paths = '[]'::jsonb
        where id = $1`,
      [completeLegacy.assignmentId],
    );
    const completed = await completeDemoPurge(completeLegacy.assignmentId);
    expect(completed.state).toBe("purged");
    expect(completed.purgedAt).not.toBeNull();
    const afterComplete = await postgres.query<{
      storage_reconcile_until: Date | null;
      storage_reconciled_at: Date | null;
    }>(
      `select storage_reconcile_until, storage_reconciled_at
         from private.demo_assignments where id = $1`,
      [completeLegacy.assignmentId],
    );
    expect(afterComplete.rows[0]?.storage_reconcile_until).not.toBeNull();
    const reconciled = await finishDemoStorageReconciliation(
      completeLegacy.assignmentId,
    );
    expect(reconciled.storageReconciledAt).not.toBeNull();
  });
});

describe("H2 due queue prioritizes lifecycle work", () => {
  it("returns and purges an expired active row despite more than 25 older reconciliation rows", async () => {
    const insertedIds: string[] = [];
    try {
      for (let index = 0; index < 26; index += 1) {
        const rows = await postgres.query<{ id: string }>(
          `insert into private.demo_assignments
             (token_hash, ip_hash, state, created_at, updated_at,
              purging_started_at, domain_purged_at, purged_at,
              snapshot_captured, storage_reconcile_until)
           values ($1, $2, 'purged',
                   now() - interval '1 day' + ($3 * interval '1 second'),
                   now(), now() - interval '1 day' + ($3 * interval '1 second'),
                   now() - interval '1 day', now() - interval '1 day',
                   true, now() + interval '10 minutes')
           returning id`,
          [
            sha256(`h2-purged-token:${run.id}:${index}`),
            sha256(`h2-purged-ip:${run.id}:${index}`),
            index,
          ],
        );
        insertedIds.push(rows.rows[0]!.id);
      }

      const active = await claimDemoSlot({
        tokenHash: sha256(`h2-active:${randomUUID()}`),
        ipHash: sha256(`h2-active-ip:${randomUUID()}`),
      });
      insertedIds.push(active.assignmentId);
      await postgres.query(
        `update private.demo_assignments
            set state = 'active',
                created_at = now() - interval '5 minutes',
                idle_expires_at = now() - interval '2 minutes',
                expires_at = now() - interval '1 minute'
          where id = $1`,
        [active.assignmentId],
      );

      const due = await listDueDemoAssignments(25);
      expect(
        due.find((entry) => entry.assignmentId === active.assignmentId),
      ).toMatchObject({ state: "active", reason: "expired" });

      const purged = await purgeDemoAssignment(active.assignmentId);
      expect(purged.status).toBe("purged");
      if (purged.status !== "preflight_failed") {
        expect(purged.state).toBe("purged");
      }
    } finally {
      if (insertedIds.length > 0) {
        await postgres.query(
          "delete from private.demo_assignments where id = any($1::uuid[])",
          [insertedIds],
        );
      }
    }
  });
});

describe("M1 scoped own membership visibility", () => {
  it("hides a real user's legacy membership in a demo org while keeping own real membership", async () => {
    const seeded = await seedActiveDemoAssignment(run, "m1-real");
    const real = await createAuthUser({ label: "m1-real-user" });
    const realOrg = await createRealOrganization("m1-real-org");
    await insertMembershipFixture(realOrg, real.id, "owner");
    await insertMembershipFixture(seeded.organizationId, real.id, "customer");

    const rows = await withUserTransaction(claimsFor(real.id), (tx) =>
      tx.execute<{ organization_id: string }>(
        sql`select organization_id from public.memberships`,
        "objects",
      ),
    );
    expect(rows.map((row) => row.organization_id)).toEqual([realOrg]);
  });

  it("hides an active demo user's legacy membership in a real org while keeping own demo membership", async () => {
    const seeded = await seedActiveDemoAssignment(run, "m1-demo");
    const real = await createAuthUser({ label: "m1-demo-real-owner" });
    const realOrg = await createRealOrganization("m1-demo-real-org");
    await insertMembershipFixture(realOrg, real.id, "owner");
    await insertMembershipFixture(realOrg, seeded.customer.id, "customer");

    const rows = await withUserTransaction(
      claimsFor(seeded.customer.id),
      (tx) =>
        tx.execute<{ organization_id: string }>(
          sql`select organization_id from public.memberships`,
          "objects",
        ),
    );
    expect(rows.map((row) => row.organization_id)).toEqual([
      seeded.organizationId,
    ]);
  });
});

describe("M2 scoped own terminal attachment metadata", () => {
  it("denies legacy, orphan, mismatch and revoked identities their own terminal rows while real own rows remain visible", async () => {
    const realOrg = await createRealOrganization("m2-attachments");
    const real = await createAuthUser({ label: "m2-real" });

    const legacy = await createAuthUser({ label: "m2-legacy" });
    const legacyAssignment = await claimDemoSlot({
      tokenHash: sha256(`m2-legacy:${randomUUID()}`),
      ipHash: sha256(`m2-legacy-ip:${randomUUID()}`),
    });
    await postgres.query(
      `update private.demo_assignments
          set customer_user_id = $2, state = 'active'
        where id = $1`,
      [legacyAssignment.assignmentId, legacy.id],
    );

    const orphan = await createAuthUser({
      label: "m2-orphan",
      appMetadata: {
        tcktr_demo: true,
        demo_assignment_id: run.uuid(),
        demo_persona: "customer",
      },
    });

    const mismatch = await createAuthUser({
      label: "m2-mismatch",
      appMetadata: {
        tcktr_demo: true,
        demo_assignment_id: run.uuid(),
        demo_persona: "customer",
      },
    });
    const mismatchAssignment = await claimDemoSlot({
      tokenHash: sha256(`m2-mismatch:${randomUUID()}`),
      ipHash: sha256(`m2-mismatch-ip:${randomUUID()}`),
    });
    await postgres.query(
      `update private.demo_assignments
          set customer_user_id = $2, state = 'active'
        where id = $1`,
      [mismatchAssignment.assignmentId, mismatch.id],
    );

    const seeded = await seedActiveDemoAssignment(run, "m2-revoked");
    await retireDemoAssignment(seeded.tokenHash);

    const identities = [
      { name: "legacy", id: legacy.id },
      { name: "orphan", id: orphan.id },
      { name: "mismatch", id: mismatch.id },
      { name: "revoked", id: seeded.customer.id },
    ];
    for (const identity of identities) {
      const pending = await insertPendingAttachment({
        organizationId: realOrg,
        uploadedBy: identity.id,
      });
      const expired = await insertPendingAttachment({
        organizationId: realOrg,
        uploadedBy: identity.id,
      });
      const reclaimed = await insertPendingAttachment({
        organizationId: realOrg,
        uploadedBy: identity.id,
      });
      await postgres.query(
        "update public.message_attachments set status = 'expired' where id = $1",
        [expired.id],
      );
      await postgres.query(
        "update public.message_attachments set status = 'expired' where id = $1",
        [reclaimed.id],
      );
      await postgres.query(
        "update public.message_attachments set status = 'reclaimed' where id = $1",
        [reclaimed.id],
      );
      const visible = await withUserTransaction(claimsFor(identity.id), (tx) =>
        tx.execute<{ id: string }>(
          sql`select id from public.message_attachments`,
          "objects",
        ),
      );
      expect(visible, identity.name).toEqual([]);
      expect(pending.status).toBe("pending");
    }

    const own = await insertPendingAttachment({
      organizationId: realOrg,
      uploadedBy: real.id,
    });
    const visible = await withUserTransaction(claimsFor(real.id), (tx) =>
      tx.execute<{ id: string }>(
        sql`select id from public.message_attachments`,
        "objects",
      ),
    );
    expect(visible.map((row) => row.id)).toContain(own.id);
  });
});

describe("L1 null-claims trigger hardening", () => {
  it("rejects null-claims demo attachment inserts/updates while real-org maintenance still works", async () => {
    const seeded = await seedActiveDemoAssignment(run, "l1-attachments");
    const demoId = run.uuid();
    const insertError = await postgres
      .query(
        `insert into public.message_attachments
           (id, organization_id, uploaded_by, storage_path, original_filename,
            content_type, size_bytes, status)
         values ($1, $2, $3, $4, 'demo.png', 'image/png', 10, 'pending')`,
        [demoId, seeded.organizationId, seeded.customer.id, demoId],
      )
      .catch((error: unknown) => error);
    expect(sqlState(insertError)).toBe("42501");
    expect(errorMessage(insertError)).toContain("demo_attachments_forbidden");

    const fixture = await withDemoFixtureTriggersDisabled(postgres, () =>
      insertPendingAttachment({
        organizationId: seeded.organizationId,
        uploadedBy: seeded.customer.id,
      }),
    );
    const updateError = await postgres
      .query(
        "update public.message_attachments set status = 'expired' where id = $1",
        [fixture.id],
      )
      .catch((error: unknown) => error);
    expect(sqlState(updateError)).toBe("42501");
    expect(errorMessage(updateError)).toContain("demo_attachments_forbidden");

    const realOrg = await createRealOrganization("l1-real");
    const real = await createAuthUser({ label: "l1-real-user" });
    await postgres.query(
      `insert into public.memberships (organization_id, user_id, role, status)
       values ($1, $2, 'owner', 'active')`,
      [realOrg, real.id],
    );
    const realRow = await insertPendingAttachment({
      organizationId: realOrg,
      uploadedBy: real.id,
    });
    await postgres.query(
      "update public.message_attachments set status = 'expired' where id = $1",
      [realRow.id],
    );
    const status = await postgres.query<{ status: string }>(
      "select status from public.message_attachments where id = $1",
      [realRow.id],
    );
    expect(status.rows[0]?.status).toBe("expired");
  });

  it("rejects null-claims demo profile avatar set/change while real profile maintenance works", async () => {
    const seeded = await seedActiveDemoAssignment(run, "l1-avatars");
    const demoError = await postgres
      .query("update public.profiles set avatar_path = $2 where id = $1", [
        seeded.customer.id,
        `${seeded.customer.id}/${randomUUID()}`,
      ])
      .catch((error: unknown) => error);
    expect(sqlState(demoError)).toBe("42501");
    expect(errorMessage(demoError)).toContain("demo_avatar_forbidden");

    const legacy = await createAuthUser({ label: "l1-legacy-avatar" });
    const legacyAssignment = await claimDemoSlot({
      tokenHash: sha256(`l1-avatar:${randomUUID()}`),
      ipHash: sha256(`l1-avatar-ip:${randomUUID()}`),
    });
    await postgres.query(
      "update private.demo_assignments set customer_user_id = $2 where id = $1",
      [legacyAssignment.assignmentId, legacy.id],
    );
    const legacyError = await postgres
      .query("update public.profiles set avatar_path = $2 where id = $1", [
        legacy.id,
        `${legacy.id}/${randomUUID()}`,
      ])
      .catch((error: unknown) => error);
    expect(sqlState(legacyError)).toBe("42501");
    expect(errorMessage(legacyError)).toContain("demo_avatar_forbidden");

    const real = await createAuthUser({ label: "l1-real-avatar" });
    const path = `${real.id}/${randomUUID()}`;
    await postgres.query(
      "update public.profiles set avatar_path = $2 where id = $1",
      [real.id, path],
    );
    const updated = await postgres.query<{ avatar_path: string | null }>(
      "select avatar_path from public.profiles where id = $1",
      [real.id],
    );
    expect(updated.rows[0]?.avatar_path).toBe(path);
    await postgres.query(
      "update public.profiles set avatar_path = null where id = $1",
      [real.id],
    );
  });
});

describe("L2 fail-closed identity metadata", () => {
  it("returns null assignment/organisation/persona metadata for non-active statuses", async () => {
    const real = await createAuthUser({ label: "l2-real" });
    expect(await currentIdentity(real.id)).toMatchObject({
      status: "real",
      assignment_id: null,
      organization_id: null,
      organization_slug: null,
      persona: null,
      assignment_state: null,
      idle_expires_at: null,
      expires_at: null,
    });

    const orphan = await createAuthUser({
      label: "l2-orphan",
      appMetadata: {
        tcktr_demo: true,
        demo_assignment_id: run.uuid(),
        demo_persona: "customer",
      },
    });
    expect(await currentIdentity(orphan.id)).toMatchObject({
      status: "orphan_demo",
      assignment_id: null,
      organization_id: null,
      organization_slug: null,
      persona: null,
      assignment_state: null,
      idle_expires_at: null,
      expires_at: null,
    });

    const legacy = await createAuthUser({ label: "l2-legacy" });
    const legacyAssignment = await claimDemoSlot({
      tokenHash: sha256(`l2-legacy:${randomUUID()}`),
      ipHash: sha256(`l2-legacy-ip:${randomUUID()}`),
    });
    await postgres.query(
      `update private.demo_assignments
          set customer_user_id = $2, state = 'active'
        where id = $1`,
      [legacyAssignment.assignmentId, legacy.id],
    );
    expect(await currentIdentity(legacy.id)).toMatchObject({
      status: "legacy_demo",
      assignment_id: null,
      organization_id: null,
      organization_slug: null,
      persona: null,
      assignment_state: null,
      idle_expires_at: null,
      expires_at: null,
    });

    const mismatch = await createAuthUser({
      label: "l2-mismatch",
      appMetadata: {
        tcktr_demo: true,
        demo_assignment_id: run.uuid(),
        demo_persona: "customer",
      },
    });
    const mismatchAssignment = await claimDemoSlot({
      tokenHash: sha256(`l2-mismatch:${randomUUID()}`),
      ipHash: sha256(`l2-mismatch-ip:${randomUUID()}`),
    });
    await postgres.query(
      `update private.demo_assignments
          set customer_user_id = $2, state = 'active'
        where id = $1`,
      [mismatchAssignment.assignmentId, mismatch.id],
    );
    expect(await currentIdentity(mismatch.id)).toMatchObject({
      status: "mismatch_demo",
      assignment_id: null,
      organization_id: null,
      organization_slug: null,
      persona: null,
      assignment_state: null,
      idle_expires_at: null,
      expires_at: null,
    });

    const seeded = await seedActiveDemoAssignment(run, "l2-revoked");
    await retireDemoAssignment(seeded.tokenHash);
    expect(await currentIdentity(seeded.customer.id)).toMatchObject({
      status: "revoked_demo",
      assignment_id: null,
      organization_id: null,
      organization_slug: null,
      persona: null,
      assignment_state: null,
      idle_expires_at: null,
      expires_at: null,
    });

    const active = await seedActiveDemoAssignment(run, "l2-active");
    const activeIdentity = await currentIdentity(active.customer.id);
    expect(activeIdentity).toMatchObject({
      status: "active_demo",
      assignment_id: active.assignmentId,
      organization_id: active.organizationId,
      organization_slug: active.organizationSlug,
      persona: "customer",
      assignment_state: "active",
    });
  });
});

describe("L3 duplicate persona slot registration", () => {
  it("rejects the same Auth UID in another persona slot of the same assignment", async () => {
    const claimed = await claimDemoSlot({
      tokenHash: sha256(`l3:${randomUUID()}`),
      ipHash: sha256(`l3-ip:${randomUUID()}`),
    });
    const user = await createAuthUser({
      label: "l3-user",
      appMetadata: {
        tcktr_demo: true,
        demo_assignment_id: claimed.assignmentId,
        demo_persona: "customer",
      },
    });
    await registerDemoPersonaIdentity({
      assignmentId: claimed.assignmentId,
      persona: "customer",
      userId: user.id,
    });
    await postgres.query(
      `update auth.users
          set raw_app_meta_data = jsonb_set(
                raw_app_meta_data,
                '{demo_persona}',
                '"agent"'::jsonb
              )
        where id = $1`,
      [user.id],
    );
    const error = await registerDemoPersonaIdentity({
      assignmentId: claimed.assignmentId,
      persona: "agent",
      userId: user.id,
    }).catch((caught: unknown) => caught);
    const messages: string[] = [];
    let current: unknown = error;
    for (let depth = 0; depth < 8 && current; depth += 1) {
      if (typeof current === "object" && current !== null) {
        const message = (current as { message?: unknown }).message;
        if (typeof message === "string") messages.push(message);
        current = (current as { cause?: unknown }).cause;
      } else {
        break;
      }
    }
    expect(messages.join(" | ")).toContain("demo_persona_identity_in_use");
    const row = await postgres.query<{
      customer_user_id: string;
      agent_user_id: string | null;
    }>(
      "select customer_user_id, agent_user_id from private.demo_assignments where id = $1",
      [claimed.assignmentId],
    );
    expect(row.rows[0]).toEqual({
      customer_user_id: user.id,
      agent_user_id: null,
    });
  });
});

describe("D5 real Storage read revocation", () => {
  async function createAvailableDemoAttachment(seeded: {
    organizationId: string;
    customer: { id: string };
  }) {
    const ticket = await postgres.query<{ id: string }>(
      `select id from public.tickets
        where organization_id = $1 and customer_user_id = $2
        order by number asc limit 1`,
      [seeded.organizationId, seeded.customer.id],
    );
    expect(ticket.rows[0]?.id).toBeTruthy();
    const message = await postgres.query<{ id: string }>(
      `insert into public.messages
         (organization_id, ticket_id, author_user_id, visibility, body)
       values ($1, $2, $3, 'public', 'Attachment storage probe')
       returning id`,
      [seeded.organizationId, ticket.rows[0]!.id, seeded.customer.id],
    );
    const path = run.uuid();
    await withDemoFixtureTriggersDisabled(postgres, async () => {
      await postgres.query(
        `insert into public.message_attachments
           (id, organization_id, uploaded_by, storage_path, original_filename,
            content_type, size_bytes, status)
         values ($1, $2, $3, $4, 'probe.png', 'image/png', 10, 'pending')`,
        [path, seeded.organizationId, seeded.customer.id, path],
      );
      await postgres.query(
        "update public.message_attachments set verified_at = now() where id = $1",
        [path],
      );
      await postgres.query(
        `update public.message_attachments
            set message_id = $2, status = 'available'
          where id = $1`,
        [path, message.rows[0]!.id],
      );
    });
    const uploaded = await admin.storage
      .from("attachments")
      .upload(path, PNG, { contentType: "image/png", upsert: false });
    expect(uploaded.error).toBeNull();
    run.trackAttachmentPath(path);
    return path;
  }

  async function storageRead(token: string, path: string): Promise<Response> {
    return fetch(`${storageUrl}/object/attachments/${path}`, {
      headers: {
        apikey: requiredEnv("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY"),
        authorization: `Bearer ${token}`,
      },
    });
  }

  it("allows an active demo read, denies orphan reads, and denies stale JWTs after retire and purge", async () => {
    const seeded = await seedActiveDemoAssignment(run, "d5-storage");
    const path = await createAvailableDemoAttachment(seeded);
    const password = await updateDemoAuthUserPassword(seeded.customer.id);
    const token = await signIn(
      `demo-${seeded.assignmentId}-customer@demo.invalid`,
      password,
    );

    const activeRead = await storageRead(token, path);
    expect(activeRead.ok).toBe(true);

    const orphan = await createAuthUser({
      label: "d5-orphan",
      appMetadata: {
        tcktr_demo: true,
        demo_assignment_id: run.uuid(),
        demo_persona: "customer",
      },
    });
    const orphanToken = await signIn(orphan.email, orphan.password);
    expect((await storageRead(orphanToken, path)).ok).toBe(false);

    const retired = await retireDemoAssignment(seeded.tokenHash);
    expect(retired?.state).toBe("purging");
    expect((await storageRead(token, path)).ok).toBe(false);

    const purged = await purgeDemoAssignment(seeded.assignmentId);
    expect(purged.status).toBe("purged");
    expect((await storageRead(token, path)).ok).toBe(false);
  });
});
