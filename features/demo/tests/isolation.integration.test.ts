import { createHash, randomBytes, randomUUID } from "node:crypto";
import { sql } from "drizzle-orm";
import { createClient } from "@supabase/supabase-js";
import pg from "pg";
import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
import {
  createIntegrationAdminClient,
  createIntegrationRun,
} from "@/tests/support/integration-run";
import { requiredEnv } from "@/tests/support/env";
import { claimsFor } from "@/tests/support/attachments";
import { withUserTransaction } from "@/lib/db/with-user-transaction";
import { purgeDemoAssignment } from "@/features/demo/server/purge";
import { claimDemoSlot } from "@/features/demo/server/assignments";
import {
  createAttachmentUpload,
  removeAttachmentUpload,
  verifyAttachmentUpload,
} from "@/features/attachments/mutations";
import { removeOwnAvatar, uploadOwnAvatar } from "@/features/account/mutations";
import { uploadAvatarObject } from "@/lib/storage";
import { ForbiddenError } from "@/lib/observability/errors";
import { updateDemoAuthUserPassword } from "@/features/demo/server/auth-users";
import {
  seedActiveDemoAssignment,
  withDemoFixtureTriggersDisabled,
} from "./demo-fixtures";
import {
  baselineAssignmentIds,
  purgeAndDeleteNewAssignments,
} from "./service-helpers";

const run = createIntegrationRun("demo-isolation");
const admin = createIntegrationAdminClient();
const storageUrl = `${requiredEnv("NEXT_PUBLIC_SUPABASE_URL")}/storage/v1`;
const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

let postgres: pg.Client;
let baseline: Set<string>;
const restoreMappings: Array<{ assignmentId: string; customerId: string }> = [];

function sha256(value: string): string {
  return createHash("sha256").update(value).digest("hex");
}

async function createRealFixture(label: string, authenticated = false) {
  if (authenticated) {
    const owner = await run.createAuthenticatedUser({ key: `${label}-owner` });
    await postgres.query(
      "insert into public.profiles (id, display_name) values ($1, $2)",
      [owner.id, `${label} owner`],
    );
    run.trackProfile(owner.id);
    return { owner, password: owner.password, token: owner.accessToken };
  }
  const confirmed = await run.createConfirmedUser(`${label}-owner`);
  await postgres.query(
    "insert into public.profiles (id, display_name) values ($1, $2)",
    [confirmed.id, `${label} owner`],
  );
  run.trackProfile(confirmed.id);
  return { owner: confirmed, password: null, token: null };
}

async function createRealOrganization(ownerId: string, label: string) {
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
  await postgres.query(
    `insert into public.memberships (organization_id, user_id, role, status)
     values ($1, $2, 'owner', 'active')`,
    [orgId, ownerId],
  );
  return { orgId, slug };
}

async function createRealTicketFixture(input: {
  orgId: string;
  ownerId: string;
  customerId: string;
}) {
  const ticket = await postgres.query<{ id: string; number: number }>(
    `insert into public.tickets
       (organization_id, customer_user_id, subject, assignee_user_id,
        status, priority, version)
     values ($1, $2, 'Isolation probe', $3, 'open', 'normal', 1)
     returning id, number`,
    [input.orgId, input.customerId, input.ownerId],
  );
  const ticketId = ticket.rows[0]!.id;
  const message = await postgres.query<{ id: string }>(
    `insert into public.messages
       (organization_id, ticket_id, author_user_id, visibility, body)
     values ($1, $2, $3, 'public', 'Isolation probe message')
     returning id`,
    [input.orgId, ticketId, input.ownerId],
  );
  const attachmentId = run.uuid();
  await postgres.query(
    `insert into public.message_attachments
       (id, organization_id, uploaded_by, storage_path, original_filename,
        content_type, size_bytes, status)
     values ($1, $2, $3, $4, 'probe.png', 'image/png', 10, 'pending')`,
    [attachmentId, input.orgId, input.ownerId, attachmentId],
  );
  const verifiedAt = new Date();
  await postgres.query(
    "update public.message_attachments set verified_at = $2 where id = $1",
    [attachmentId, verifiedAt],
  );
  await postgres.query(
    `update public.message_attachments
        set message_id = $2, status = 'available'
      where id = $1`,
    [attachmentId, message.rows[0]!.id],
  );
  const notification = await postgres.query<{ id: string }>(
    `insert into public.notifications
       (organization_id, recipient_user_id, ticket_id, type, payload)
     values ($1, $2, $3, 'ticket.reply_public_staff', '{}'::jsonb)
     returning id`,
    [input.orgId, input.ownerId, ticketId],
  );
  return {
    ticketId,
    attachmentId,
    notificationId: notification.rows[0]!.id,
  };
}

async function errorOf(promise: Promise<unknown>): Promise<{
  code?: string;
  message?: string;
}> {
  try {
    await promise;
  } catch (error) {
    let code: string | undefined;
    const messages: string[] = [];
    let current: unknown = error;
    for (let depth = 0; depth < 8 && current; depth += 1) {
      if (typeof current === "object" && current !== null) {
        const record = current as { code?: unknown; message?: unknown };
        if (code === undefined && typeof record.code === "string") {
          code = record.code;
        }
        if (typeof record.message === "string") {
          messages.push(record.message);
        }
        current = (current as { cause?: unknown }).cause;
      } else {
        break;
      }
    }
    return { code, message: messages.join(" | ") };
  }
  throw new Error("expected operation to fail");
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

beforeAll(async () => {
  postgres = new pg.Client({
    connectionString: requiredEnv("DIRECT_DATABASE_URL"),
  });
  await postgres.connect();
  baseline = await baselineAssignmentIds(postgres);
});

afterEach(async () => {
  while (restoreMappings.length > 0) {
    const item = restoreMappings.pop()!;
    await postgres.query(
      "update private.demo_assignments set customer_user_id = $2 where id = $1",
      [item.assignmentId, item.customerId],
    );
  }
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

describe("demo/real database isolation", () => {
  it("rejects demo users creating organisations and accepting real invitations", async () => {
    const seeded = await seedActiveDemoAssignment(run, "create-org");
    const slug = run.slug("demo-created");
    await expect(
      withUserTransaction(claimsFor(seeded.owner.id), (tx) =>
        tx.execute(
          sql`select private.create_organization('Demo Org', ${slug}::text)`,
        ),
      ),
    ).rejects.toThrow();
    const orgRows = await postgres.query<{ total: number }>(
      "select count(*)::int as total from public.organizations where slug = $1",
      [slug],
    );
    expect(orgRows.rows[0]?.total).toBe(0);

    const invitee = await createRealFixture("real-invitee");
    const realOrg = await createRealOrganization(
      invitee.owner.id,
      "real-invite-org",
    );
    const email = `demo-${seeded.assignmentId}-customer@demo.invalid`;
    const token = randomBytes(32).toString("base64url");
    const tokenHash = sha256(token);
    await postgres.query(
      `insert into public.invitations
         (organization_id, email, role, token_hash, invited_by)
       values ($1, $2, 'agent', $3, $4)`,
      [realOrg.orgId, email, tokenHash, invitee.owner.id],
    );
    const error = await errorOf(
      withUserTransaction(claimsFor(seeded.customer.id), (tx) =>
        tx.execute(
          sql`select * from private.accept_invitation(${tokenHash}::text)`,
        ),
      ),
    );
    expect(error.code).toBe("42501");
    expect(error.message).toContain("demo_invitation_acceptance_forbidden");
    const membership = await postgres.query<{ total: number }>(
      "select count(*)::int as total from public.memberships where organization_id = $1 and user_id = $2",
      [realOrg.orgId, seeded.customer.id],
    );
    expect(membership.rows[0]?.total).toBe(0);
  });

  it("rejects real users accepting demo invitations and old invitation tokens after rotation", async () => {
    const seeded = await seedActiveDemoAssignment(run, "accept-demo");
    const realUser = await createRealFixture("real-accept");
    const email = (
      await postgres.query<{ email: string }>(
        "select email from auth.users where id = $1",
        [realUser.owner.id],
      )
    ).rows[0]!.email;
    const token = randomBytes(32).toString("base64url");
    const tokenHash = sha256(token);
    await postgres.query(
      "alter table public.invitations disable trigger invitations_enforce_demo_scope",
    );
    try {
      await postgres.query(
        `insert into public.invitations
           (organization_id, email, role, token_hash, invited_by)
         values ($1, $2, 'customer', $3, $4)`,
        [
          seeded.organizationId,
          email.toLowerCase(),
          tokenHash,
          seeded.owner.id,
        ],
      );
    } finally {
      await postgres.query(
        "alter table public.invitations enable trigger invitations_enforce_demo_scope",
      );
    }
    const demoInviteError = await errorOf(
      withUserTransaction(claimsFor(realUser.owner.id), (tx) =>
        tx.execute(
          sql`select * from private.accept_invitation(${tokenHash}::text)`,
        ),
      ),
    );
    expect(demoInviteError.code).toBe("42501");
    expect(demoInviteError.message).toContain(
      "demo_organization_invitation_forbidden",
    );

    // Old token rotation in a real org revalidates the current row hash.
    const realOwner = await createRealFixture("real-rotator");
    const invitee = await run.createConfirmedUser("real-rotated-invitee");
    await postgres.query(
      "insert into public.profiles (id, display_name) values ($1, 'Invitee')",
      [invitee.id],
    );
    run.trackProfile(invitee.id);
    const realOrg = await createRealOrganization(
      realOwner.owner.id,
      "real-rotate",
    );
    const oldTokenHash = sha256("old-token");
    const newTokenHash = sha256("new-token");
    const inviteeEmail = (
      await postgres.query<{ email: string }>(
        "select email from auth.users where id = $1",
        [invitee.id],
      )
    ).rows[0]!.email;
    const invitation = await postgres.query<{ id: string }>(
      `insert into public.invitations
         (organization_id, email, role, token_hash, invited_by)
       values ($1, $2, 'agent', $3, $4)
       returning id`,
      [
        realOrg.orgId,
        inviteeEmail.toLowerCase(),
        oldTokenHash,
        realOwner.owner.id,
      ],
    );
    await postgres.query(
      "update public.invitations set token_hash = $2 where id = $1",
      [invitation.rows[0]!.id, newTokenHash],
    );
    const oldError = await errorOf(
      withUserTransaction(claimsFor(invitee.id), (tx) =>
        tx.execute(
          sql`select * from private.accept_invitation(${oldTokenHash}::text)`,
        ),
      ),
    );
    expect(oldError.code).toBe("P0002");
    const accepted = await withUserTransaction(claimsFor(invitee.id), (tx) =>
      tx.execute<{ role: string }>(
        sql`select role from private.accept_invitation(${newTokenHash}::text)`,
        "objects",
      ),
    );
    expect(accepted[0]?.role).toBe("agent");
  });

  it("denies demo invitation creation and regeneration in both RLS and triggers", async () => {
    const seeded = await seedActiveDemoAssignment(run, "invites");
    const email = `invite-${run.id}@example.test`;
    const insertError = await errorOf(
      withUserTransaction(claimsFor(seeded.owner.id), (tx) =>
        tx.execute(
          sql`insert into public.invitations
                (organization_id, email, role, token_hash, invited_by)
              values (${seeded.organizationId}::uuid, ${email}::text,
                      'agent', ${"a".repeat(64)}::text, ${seeded.owner.id}::uuid)`,
        ),
      ),
    );
    expect(insertError.code).toBe("42501");

    await postgres.query(
      "alter table public.invitations disable trigger invitations_enforce_demo_scope",
    );
    let invitationId: string;
    try {
      const inserted = await postgres.query<{ id: string }>(
        `insert into public.invitations
           (organization_id, email, role, token_hash, invited_by)
         values ($1, $2, 'agent', $3, $4)
         returning id`,
        [seeded.organizationId, email, "b".repeat(64), seeded.owner.id],
      );
      invitationId = inserted.rows[0]!.id;
    } finally {
      await postgres.query(
        "alter table public.invitations enable trigger invitations_enforce_demo_scope",
      );
    }

    const directUpdate = await errorOf(
      postgres.query(
        "update public.invitations set token_hash = $2 where id = $1",
        [invitationId, "c".repeat(64)],
      ),
    );
    expect(directUpdate.code).toBe("42501");
    expect(directUpdate.message).toContain(
      "demo_organization_invitations_forbidden",
    );
    const directInsert = await errorOf(
      postgres.query(
        `insert into public.invitations
           (organization_id, email, role, token_hash, invited_by)
         values ($1, $2, 'agent', $3, $4)`,
        [seeded.organizationId, `x-${email}`, "d".repeat(64), seeded.owner.id],
      ),
    );
    expect(directInsert.code).toBe("42501");

    const ownerUpdate = await withUserTransaction(
      claimsFor(seeded.owner.id),
      (tx) =>
        tx.execute<{ id: string }>(
          sql`update public.invitations
                 set token_hash = ${"e".repeat(64)}::text
               where id = ${invitationId}::uuid
               returning id`,
          "objects",
        ),
    );
    expect(ownerUpdate).toEqual([]);
    const unchanged = await postgres.query<{ token_hash: string }>(
      "select token_hash from public.invitations where id = $1",
      [invitationId],
    );
    expect(unchanged.rows[0]?.token_hash).toBe("b".repeat(64));
  });

  it("rejects direct demo/real membership mixing inserts and updates", async () => {
    const seeded = await seedActiveDemoAssignment(run, "mixing");
    const real = await createRealFixture("mixing-real");
    const realOrg = await createRealOrganization(real.owner.id, "mixing-org");

    const demoIntoReal = await errorOf(
      postgres.query(
        `insert into public.memberships (organization_id, user_id, role, status)
         values ($1, $2, 'agent', 'active')`,
        [realOrg.orgId, seeded.customer.id],
      ),
    );
    expect(demoIntoReal.code).toBe("42501");

    const realIntoDemo = await errorOf(
      postgres.query(
        `insert into public.memberships (organization_id, user_id, role, status)
         values ($1, $2, 'agent', 'active')`,
        [seeded.organizationId, real.owner.id],
      ),
    );
    expect(realIntoDemo.code).toBe("42501");

    const realMembership = await postgres.query<{ id: string }>(
      "select id from public.memberships where organization_id = $1 and user_id = $2",
      [realOrg.orgId, real.owner.id],
    );
    const moveRealIntoDemo = await errorOf(
      postgres.query(
        "update public.memberships set organization_id = $2 where id = $1",
        [realMembership.rows[0]!.id, seeded.organizationId],
      ),
    );
    expect(moveRealIntoDemo.code).toBe("42501");
    const moveDemoIntoReal = await errorOf(
      postgres.query(
        "update public.memberships set organization_id = $2 where organization_id = $1 and user_id = $3",
        [seeded.organizationId, realOrg.orgId, seeded.customer.id],
      ),
    );
    expect(moveDemoIntoReal.code).toBe("42501");
  });

  it("denies legacy mixed membership reads before purge across helpers, RLS and Storage", async () => {
    const seeded = await seedActiveDemoAssignment(run, "legacy-mixed");
    const legacyEmail = `legacy-${run.id}-mixed@example.test`;
    const legacyPassword = `E2e!${randomUUID()}`;
    const legacyAuth = await admin.auth.admin.createUser({
      email: legacyEmail,
      password: legacyPassword,
      email_confirm: true,
    });
    expect(legacyAuth.error).toBeNull();
    const legacyId = legacyAuth.data.user!.id;
    run.trackAuthUser(legacyId);

    // Map the unmarked identity to the active assignment and make it a legacy
    // mixed member of a real organisation.
    await postgres.query(
      `update private.demo_assignments
          set customer_user_id = $2
        where id = $1`,
      [seeded.assignmentId, legacyId],
    );
    restoreMappings.push({
      assignmentId: seeded.assignmentId,
      customerId: seeded.customer.id,
    });
    await postgres.query(
      "insert into public.profiles (id, display_name) values ($1, 'Legacy Mixed')",
      [legacyId],
    );
    run.trackProfile(legacyId);

    const realOwner = await createRealFixture("mixed-owner");
    const realCustomer = await run.createConfirmedUser("mixed-customer");
    await postgres.query(
      "insert into public.profiles (id, display_name) values ($1, 'Mixed Customer')",
      [realCustomer.id],
    );
    run.trackProfile(realCustomer.id);
    const realOrg = await createRealOrganization(
      realOwner.owner.id,
      "mixed-real",
    );
    await postgres.query(
      `insert into public.memberships (organization_id, user_id, role, status)
       values ($1, $2, 'customer', 'active')`,
      [realOrg.orgId, realCustomer.id],
    );
    const realTicket = await createRealTicketFixture({
      orgId: realOrg.orgId,
      ownerId: realOwner.owner.id,
      customerId: realCustomer.id,
    });
    await postgres.query(
      "alter table public.memberships disable trigger memberships_enforce_demo_scope",
    );
    try {
      await postgres.query(
        `insert into public.memberships (organization_id, user_id, role, status)
         values ($1, $2, 'agent', 'active')`,
        [realOrg.orgId, legacyId],
      );
    } finally {
      await postgres.query(
        "alter table public.memberships enable trigger memberships_enforce_demo_scope",
      );
    }
    // Upload the real attachment object through the admin client so direct
    // Storage access can be tested against an existing object.
    const uploaded = await admin.storage
      .from("attachments")
      .upload(realTicket.attachmentId, PNG, {
        contentType: "image/png",
        upsert: false,
      });
    expect(uploaded.error).toBeNull();
    run.trackAttachmentPath(realTicket.attachmentId);

    const status = await postgres.query<{ status: string }>(
      "select private.demo_identity_status($1::uuid) as status",
      [legacyId],
    );
    expect(status.rows[0]?.status).toBe("legacy_demo");
    const scopeChecks = await postgres.query<{
      scope_real: boolean;
      scope_demo: boolean;
    }>(
      `select private.user_org_scope_ok($1::uuid, $2::uuid) as scope_real,
              private.user_org_scope_ok($1::uuid, $3::uuid) as scope_demo`,
      [legacyId, realOrg.orgId, seeded.organizationId],
    );
    expect(scopeChecks.rows[0]).toEqual({
      scope_real: false,
      scope_demo: false,
    });
    const helperChecks = await withUserTransaction(claimsFor(legacyId), (tx) =>
      tx.execute<{
        staff: boolean;
        can_view: boolean;
        can_read: boolean;
        can_access: boolean;
        can_upload: boolean;
      }>(
        sql`select private.is_active_staff(${realOrg.orgId}::uuid) as staff,
                   private.can_view_ticket(${realTicket.ticketId}::uuid) as can_view,
                   private.can_read_notification(${realTicket.notificationId}::uuid) as can_read,
                   private.can_access_attachment(${realTicket.attachmentId}::text) as can_access,
                   private.can_upload_attachment(${realTicket.attachmentId}::text, 10::bigint, 'image/png') as can_upload`,
        "objects",
      ),
    );
    expect(helperChecks[0]).toEqual({
      staff: false,
      can_view: false,
      can_read: false,
      can_access: false,
      can_upload: false,
    });

    const reads = await withUserTransaction(claimsFor(legacyId), async (tx) => {
      const result: Record<string, unknown[]> = {};
      for (const table of [
        "organizations",
        "organization_slugs",
        "memberships",
        "tickets",
        "messages",
        "notifications",
        "message_attachments",
        "profiles",
      ]) {
        result[table] = await tx.execute(
          sql.raw(`select * from public.${table}`),
          "objects",
        );
      }
      return result;
    });
    for (const [table, rows] of Object.entries(reads)) {
      expect(rows, table).toEqual([]);
    }

    const legacyToken = await signIn(legacyEmail, legacyPassword);
    const storageGet = await fetch(
      `${storageUrl}/object/attachments/${realTicket.attachmentId}`,
      {
        headers: {
          apikey: requiredEnv("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY"),
          authorization: `Bearer ${legacyToken}`,
        },
      },
    );
    expect(storageGet.ok).toBe(false);

    const deleteError = await errorOf(
      withUserTransaction(claimsFor(legacyId), (tx) =>
        tx.execute(sql`select * from private.delete_account()`),
      ),
    );
    expect(deleteError.code).toBe("42501");
    expect(deleteError.message).toContain("demo_account_deletion_forbidden");
    const legacyStill = await postgres.query<{ is_deleted: boolean }>(
      "select is_deleted from public.profiles where id = $1",
      [legacyId],
    );
    expect(legacyStill.rows[0]?.is_deleted ?? false).toBe(false);
  });

  it("keeps normal real-user organisation, invitation and membership operations working", async () => {
    const realOwner = await run.createAuthenticatedUser({
      key: "normal-owner",
    });
    await postgres.query(
      "insert into public.profiles (id, display_name) values ($1, 'Normal Owner')",
      [realOwner.id],
    );
    run.trackProfile(realOwner.id);

    const created = await withUserTransaction(claimsFor(realOwner.id), (tx) =>
      tx.execute<{ id: string }>(
        sql`select private.create_organization('Normal Org', ${run.slug("normal")}::text) as id`,
        "objects",
      ),
    );
    const orgId = created[0]!.id;
    run.trackOrganization(orgId);
    const ownerMembership = await postgres.query<{
      role: string;
      status: string;
    }>(
      "select role, status from public.memberships where organization_id = $1 and user_id = $2",
      [orgId, realOwner.id],
    );
    expect(ownerMembership.rows[0]).toEqual({
      role: "owner",
      status: "active",
    });

    const invitee = await run.createConfirmedUser("normal-invitee");
    await postgres.query(
      "insert into public.profiles (id, display_name) values ($1, 'Normal Invitee')",
      [invitee.id],
    );
    run.trackProfile(invitee.id);
    const inviteeEmail = (
      await postgres.query<{ email: string }>(
        "select email from auth.users where id = $1",
        [invitee.id],
      )
    ).rows[0]!.email;
    const tokenHash = sha256(randomUUID());
    const inserted = await withUserTransaction(claimsFor(realOwner.id), (tx) =>
      tx.execute<{ id: string }>(
        sql`insert into public.invitations
              (organization_id, email, role, token_hash, invited_by)
            values (${orgId}::uuid, ${inviteeEmail.toLowerCase()}::text,
                    'agent', ${tokenHash}::text, ${realOwner.id}::uuid)
            returning id`,
        "objects",
      ),
    );
    expect(inserted).toHaveLength(1);
    const accepted = await withUserTransaction(claimsFor(invitee.id), (tx) =>
      tx.execute<{ organization_id: string; role: string }>(
        sql`select organization_id, role
              from private.accept_invitation(${tokenHash}::text)`,
        "objects",
      ),
    );
    expect(accepted[0]).toMatchObject({
      organization_id: orgId,
      role: "agent",
    });
  });

  it("denies demo, orphan and legacy identities at app upload/finalization helpers while real uploads work with demo enabled", async () => {
    process.env.DEMO_ENABLED = "1";
    const seeded = await seedActiveDemoAssignment(run, "app-uploads");
    const demoClaims = claimsFor(seeded.customer.id);
    const demoFile = new File([PNG], "avatar.png", { type: "image/png" });

    await expect(
      createAttachmentUpload(demoClaims, seeded.organizationId, {
        originalFilename: "note.png",
        contentType: "image/png",
        sizeBytes: PNG.length,
        existingAttachmentIds: [],
      }),
    ).rejects.toBeInstanceOf(ForbiddenError);
    await expect(
      verifyAttachmentUpload(demoClaims, seeded.organizationId, run.uuid()),
    ).rejects.toBeInstanceOf(ForbiddenError);
    await expect(uploadOwnAvatar(demoClaims, demoFile)).rejects.toBeInstanceOf(
      ForbiddenError,
    );
    await expect(
      uploadAvatarObject({
        userId: seeded.customer.id,
        bytes: PNG,
        contentType: "image/png",
      }),
    ).rejects.toBeInstanceOf(ForbiddenError);

    const orphanAuth = await admin.auth.admin.createUser({
      email: `orphan-upload-${run.id}-${randomUUID()}@example.test`,
      password: `E2e!${randomUUID()}`,
      email_confirm: true,
      app_metadata: {
        tcktr_demo: true,
        demo_assignment_id: run.uuid(),
        demo_persona: "customer",
      },
    });
    expect(orphanAuth.error).toBeNull();
    const orphanId = orphanAuth.data.user!.id;
    run.trackAuthUser(orphanId);
    await expect(
      uploadAvatarObject({
        userId: orphanId,
        bytes: PNG,
        contentType: "image/png",
      }),
    ).rejects.toBeInstanceOf(ForbiddenError);

    const legacy = await run.createConfirmedUser("upload-legacy");
    const legacyClaim = await claimDemoSlot({
      tokenHash: sha256(`legacy-upload:${randomUUID()}`),
      ipHash: sha256(`legacy-ip:${randomUUID()}`),
    });
    await postgres.query(
      "update private.demo_assignments set customer_user_id = $2, state = 'active' where id = $1",
      [legacyClaim.assignmentId, legacy.id],
    );
    await expect(
      uploadAvatarObject({
        userId: legacy.id,
        bytes: PNG,
        contentType: "image/png",
      }),
    ).rejects.toBeInstanceOf(ForbiddenError);

    const realOwner = await createRealFixture("upload-real-app", true);
    const realOrg = await createRealOrganization(
      realOwner.owner.id,
      "upload-real-app",
    );
    const realClaims = claimsFor(realOwner.owner.id);
    const created = await createAttachmentUpload(realClaims, realOrg.orgId, {
      originalFilename: "note.png",
      contentType: "image/png",
      sizeBytes: PNG.length,
      existingAttachmentIds: [],
    });
    try {
      const uploaded = await directStorageUpload(
        realOwner.token!,
        created.attachmentId,
      );
      expect(uploaded.ok).toBe(true);
      const verified = await verifyAttachmentUpload(
        realClaims,
        realOrg.orgId,
        created.attachmentId,
      );
      expect(verified).toEqual({
        id: created.attachmentId,
        originalFilename: "note.png",
        contentType: "image/png",
        sizeBytes: PNG.length,
      });
    } finally {
      await removeAttachmentUpload(
        realClaims,
        realOrg.orgId,
        created.attachmentId,
      );
    }

    const avatar = await uploadOwnAvatar(
      realClaims,
      new File([PNG], "avatar.png", { type: "image/png" }),
    );
    expect(avatar.avatarUrl).toContain(`/api/avatars/${realOwner.owner.id}`);
    await removeOwnAvatar(realClaims);
  });

  it("denies demo attachment/avatar writes and direct Storage upload while real uploads work", async () => {
    const seeded = await seedActiveDemoAssignment(run, "uploads");
    const pendingPath = run.uuid();
    await withDemoFixtureTriggersDisabled(postgres, () =>
      postgres.query(
        `insert into public.message_attachments
           (id, organization_id, uploaded_by, storage_path, original_filename,
            content_type, size_bytes, status)
         values ($1, $2, $3, $4, 'demo.png', 'image/png', 10, 'pending')`,
        [pendingPath, seeded.organizationId, seeded.customer.id, pendingPath],
      ),
    );

    const demoPassword = await updateDemoAuthUserPassword(seeded.customer.id);
    const demoToken = await signIn(
      `demo-${seeded.assignmentId}-customer@demo.invalid`,
      demoPassword,
    );
    const demoStorage = await directStorageUpload(demoToken, pendingPath);
    expect(demoStorage.ok).toBe(false);

    const canUpload = await withUserTransaction(
      claimsFor(seeded.customer.id),
      (tx) =>
        tx.execute<{ ok: boolean }>(
          sql`select private.can_upload_attachment(${pendingPath}::text, 10::bigint, 'image/png') as ok`,
          "objects",
        ),
    );
    expect(canUpload[0]?.ok).toBe(false);

    const pendingInsert = await errorOf(
      withUserTransaction(claimsFor(seeded.customer.id), (tx) => {
        const newId = randomUUID();
        return tx.execute(
          sql`insert into public.message_attachments
                (id, organization_id, uploaded_by, storage_path, original_filename,
                 content_type, size_bytes, status)
              values (${newId}::uuid, ${seeded.organizationId}::uuid,
                      ${seeded.customer.id}::uuid, ${newId}::text,
                      'demo2.png', 'image/png', 10, 'pending')`,
        );
      }),
    );
    expect(pendingInsert.code).toBe("42501");

    const avatarChange = await errorOf(
      withUserTransaction(claimsFor(seeded.customer.id), (tx) =>
        tx.execute(
          sql`update public.profiles
                 set avatar_path = ${`${seeded.customer.id}/${randomUUID()}`}::text
               where id = ${seeded.customer.id}::uuid`,
        ),
      ),
    );
    expect(avatarChange.code).toBe("42501");
    expect(avatarChange.message).toContain("demo_avatar_forbidden");
    const avatarStill = await postgres.query<{ avatar_path: string | null }>(
      "select avatar_path from public.profiles where id = $1",
      [seeded.customer.id],
    );
    expect(avatarStill.rows[0]?.avatar_path).toBeNull();

    const deleteError = await errorOf(
      withUserTransaction(claimsFor(seeded.owner.id), (tx) =>
        tx.execute(sql`select * from private.delete_account()`),
      ),
    );
    expect(deleteError.code).toBe("42501");
    expect(deleteError.message).toContain("demo_account_deletion_forbidden");

    // Real uploads remain operational with the demo feature enabled.
    const realOwner = await run.createAuthenticatedUser({ key: "upload-real" });
    await postgres.query(
      "insert into public.profiles (id, display_name) values ($1, 'Upload Owner')",
      [realOwner.id],
    );
    run.trackProfile(realOwner.id);
    const realOrg = await createRealOrganization(
      realOwner.id,
      "upload-real-org",
    );
    const realPath = run.uuid();
    try {
      await withUserTransaction(claimsFor(realOwner.id), (tx) =>
        tx.execute(
          sql`insert into public.message_attachments
                (id, organization_id, uploaded_by, storage_path, original_filename,
                 content_type, size_bytes, status)
              values (${realPath}::uuid, ${realOrg.orgId}::uuid,
                      ${realOwner.id}::uuid, ${realPath}::text,
                      'real.png', 'image/png', 10, 'pending')`,
        ),
      );
      const realUpload = await directStorageUpload(
        realOwner.accessToken,
        realPath,
      );
      expect(realUpload.ok).toBe(true);
      const realCouldUpload = await withUserTransaction(
        claimsFor(realOwner.id),
        (tx) =>
          tx.execute<{ ok: boolean }>(
            sql`select private.can_upload_attachment(${realPath}::text, 10::bigint, 'image/png') as ok`,
            "objects",
          ),
      );
      expect(realCouldUpload[0]?.ok).toBe(true);
      const avatarPath = `${realOwner.id}/${randomUUID()}`;
      const avatarUpdate = await withUserTransaction(
        claimsFor(realOwner.id),
        (tx) =>
          tx.execute<{ avatar_path: string | null }>(
            sql`update public.profiles
                   set avatar_path = ${avatarPath}::text
                 where id = ${realOwner.id}::uuid
                 returning avatar_path`,
            "objects",
          ),
      );
      expect(avatarUpdate[0]?.avatar_path).toBe(avatarPath);
    } finally {
      await admin.storage
        .from("attachments")
        .remove([realPath])
        .catch(() => undefined);
    }
  });
});
