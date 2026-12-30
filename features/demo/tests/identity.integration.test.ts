import { randomUUID } from "node:crypto";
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
import { DEMO_PEOPLE } from "@/features/demo/domain";
import {
  claimDemoSlot,
  registerDemoPersonaIdentity,
  runDemoPurgePreflight,
  seedAndActivateDemoAssignment,
} from "@/features/demo/server/assignments";
import {
  createDemoAuthUser,
  DemoAuthUserError,
} from "@/features/demo/server/auth-users";
import { purgeDemoAssignment } from "@/features/demo/server/purge";
import {
  createMarkedDemoPersona,
  seedActiveDemoAssignment,
} from "./demo-fixtures";
import {
  assignmentByTokenHash,
  baselineAssignmentIds,
  purgeAndDeleteNewAssignments,
} from "./service-helpers";

const run = createIntegrationRun("demo-identity");
const admin = createIntegrationAdminClient();
const storageUrl = `${requiredEnv("NEXT_PUBLIC_SUPABASE_URL")}/storage/v1`;

let postgres: pg.Client;
let baseline: Set<string>;

async function createAdminAuthUser(input: {
  label: string;
  appMetadata?: Record<string, unknown>;
  userMetadata?: Record<string, unknown>;
}) {
  const email = `identity-${run.id}-${input.label}-${randomUUID()}@example.test`;
  const password = `E2e!${randomUUID()}`;
  const created = await admin.auth.admin.createUser({
    email,
    password,
    email_confirm: true,
    ...(input.appMetadata ? { app_metadata: input.appMetadata } : {}),
    ...(input.userMetadata ? { user_metadata: input.userMetadata } : {}),
  });
  expect(created.error).toBeNull();
  const id = created.data.user!.id;
  run.trackAuthUser(id);
  return { id, email, password };
}

async function statusOf(userId: string): Promise<string> {
  const result = await postgres.query<{ status: string }>(
    "select private.demo_identity_status($1::uuid) as status",
    [userId],
  );
  return result.rows[0]!.status;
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
    body: new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
  });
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

describe("demo identity markers and provisioning registration", () => {
  it("sets admin metadata at creation, registers each ID immediately and keeps provisioning read-denied", async () => {
    const hashes = { tokenHash: "a".repeat(64), ipHash: "b".repeat(64) };
    const claimed = await claimDemoSlot({
      tokenHash: hashes.tokenHash,
      ipHash: hashes.ipHash,
    });
    const customer = await createDemoAuthUser({
      assignmentId: claimed.assignmentId,
      persona: "customer",
    });
    run.trackAuthUser(customer.id);

    const authUser = await admin.auth.admin.getUserById(customer.id);
    expect(authUser.error).toBeNull();
    expect(authUser.data.user?.app_metadata).toMatchObject({
      tcktr_demo: true,
      demo_assignment_id: claimed.assignmentId,
      demo_persona: "customer",
    });
    expect(authUser.data.user?.user_metadata).toMatchObject({
      full_name: "Maya Chen",
    });
    expect(authUser.data.user?.user_metadata?.tcktr_demo).toBeUndefined();
    expect(
      authUser.data.user?.user_metadata?.demo_assignment_id,
    ).toBeUndefined();

    expect(await statusOf(customer.id)).toBe("orphan_demo");
    await registerDemoPersonaIdentity({
      assignmentId: claimed.assignmentId,
      persona: "customer",
      userId: customer.id,
    });

    const stored = await postgres.query<{
      state: string;
      customer_user_id: string;
      organization_id: string | null;
    }>(
      `select state, customer_user_id, organization_id
         from private.demo_assignments where id = $1`,
      [claimed.assignmentId],
    );
    expect(stored.rows[0]).toEqual({
      state: "provisioning",
      customer_user_id: customer.id,
      organization_id: null,
    });
    expect(await statusOf(customer.id)).toBe("provisioning_demo");

    const identity = await withUserTransaction(claimsFor(customer.id), (tx) =>
      tx.execute<{
        status: string;
        assignment_id: string;
        persona: string;
        assignment_state: string;
      }>(
        sql`select status, assignment_id, persona, assignment_state
              from private.demo_current_identity()`,
        "objects",
      ),
    );
    expect(identity[0]).toMatchObject({
      status: "provisioning_demo",
      assignment_id: claimed.assignmentId,
      persona: "customer",
      assignment_state: "provisioning",
    });

    const beforeOrg = await withUserTransaction(claimsFor(customer.id), (tx) =>
      tx.execute<{ id: string }>(
        sql`select id from public.organizations`,
        "objects",
      ),
    );
    expect(beforeOrg).toEqual([]);

    // Membership writes are allowed for the exact registered provisioning
    // pairing once the registry organisation relationship exists.
    const orgId = run.uuid();
    const slug = run.slug("provisioning-org");
    run.trackOrganization(orgId);
    await postgres.query(
      "insert into public.organizations (id, name, slug) values ($1, 'Provisioning', $2)",
      [orgId, slug],
    );
    await postgres.query(
      "insert into public.organization_slugs (slug, organization_id) values ($1, $2)",
      [slug, orgId],
    );
    await postgres.query(
      "update private.demo_assignments set organization_id = $2 where id = $1",
      [claimed.assignmentId, orgId],
    );
    await postgres.query(
      "insert into public.profiles (id, display_name) values ($1, 'Maya Chen')",
      [customer.id],
    );
    await postgres.query(
      `insert into public.memberships (organization_id, user_id, role, status)
       values ($1, $2, 'customer', 'active')`,
      [orgId, customer.id],
    );

    const stillDenied = await withUserTransaction(
      claimsFor(customer.id),
      (tx) =>
        tx.execute<{ id: string }>(
          sql`select id from public.organizations`,
          "objects",
        ),
    );
    expect(stillDenied).toEqual([]);
    const helperDenied = await withUserTransaction(
      claimsFor(customer.id),
      (tx) =>
        tx.execute<{ ok: boolean }>(
          sql`select private.user_org_scope_ok(${customer.id}::uuid, ${orgId}::uuid) as ok`,
          "objects",
        ),
    ).catch(() => null);
    // The internal helper itself is not granted to tcktr_app; verify via the
    // public read path instead.
    expect(helperDenied).toBeNull();
    const scope = await postgres.query<{ ok: boolean }>(
      "select private.user_org_scope_ok($1::uuid, $2::uuid) as ok",
      [customer.id, orgId],
    );
    expect(scope.rows[0]?.ok).toBe(false);
  });

  it("activates atomically with the Paul Novak owner persona, PN initials and active scoped reads", async () => {
    expect(DEMO_PEOPLE.owner).toEqual({
      name: "Paul Novak",
      initials: "PN",
      label: "Owner",
    });
    const seeded = await seedActiveDemoAssignment(run, "paul");
    expect(seeded.organizationSlug).toBe("harbour-supply");

    const ownerProfile = await postgres.query<{ display_name: string }>(
      "select display_name from public.profiles where id = $1",
      [seeded.owner.id],
    );
    expect(ownerProfile.rows[0]?.display_name).toBe("Paul Novak");

    const stored = await postgres.query<{
      state: string;
      organization_id: string;
      customer_user_id: string;
      agent_user_id: string;
      owner_user_id: string;
    }>(
      `select state, organization_id, customer_user_id, agent_user_id, owner_user_id
         from private.demo_assignments where id = $1`,
      [seeded.assignmentId],
    );
    expect(stored.rows[0]).toEqual({
      state: "active",
      organization_id: seeded.organizationId,
      customer_user_id: seeded.customer.id,
      agent_user_id: seeded.agent.id,
      owner_user_id: seeded.owner.id,
    });
    expect(await statusOf(seeded.owner.id)).toBe("active_demo");

    // Manually constructed claims without metadata still classify through
    // auth.users raw_app_meta_data, not request.jwt.claims.
    const manualClaims = {
      sub: seeded.customer.id,
      claims: { sub: seeded.customer.id },
    };
    const organizations = await withUserTransaction(manualClaims, (tx) =>
      tx.execute<{ id: string }>(
        sql`select id from public.organizations where id = ${seeded.organizationId}::uuid`,
        "objects",
      ),
    );
    expect(organizations.map((row) => row.id)).toEqual([seeded.organizationId]);
    const tickets = await withUserTransaction(manualClaims, (tx) =>
      tx.execute<{ total: number }>(
        sql`select count(*)::int as total from public.tickets
             where organization_id = ${seeded.organizationId}::uuid`,
        "objects",
      ),
    );
    expect(tickets[0]?.total).toBe(10);
    const identity = await withUserTransaction(manualClaims, (tx) =>
      tx.execute<{
        status: string;
        organization_slug: string;
        persona: string;
      }>(
        sql`select status, organization_slug, persona
              from private.demo_current_identity()`,
        "objects",
      ),
    );
    expect(identity[0]).toMatchObject({
      status: "active_demo",
      organization_slug: "harbour-supply",
      persona: "customer",
    });
  });

  it("classifies orphan, mismatch, legacy mapped and user_metadata-only identities fail-closed", async () => {
    // Marker-only orphan.
    const orphan = await createAdminAuthUser({
      label: "orphan",
      appMetadata: {
        tcktr_demo: true,
        demo_assignment_id: run.uuid(),
        demo_persona: "customer",
      },
    });
    expect(await statusOf(orphan.id)).toBe("orphan_demo");
    const orphanRealOrg = await postgres.query<{ ok: boolean }>(
      "select private.user_org_scope_ok($1::uuid, $2::uuid) as ok",
      [orphan.id, run.uuid()],
    );
    expect(orphanRealOrg.rows[0]?.ok).toBe(false);
    const orphanIdentity = await withUserTransaction(
      claimsFor(orphan.id),
      (tx) =>
        tx.execute<{ status: string }>(
          sql`select status from private.demo_current_identity()`,
          "objects",
        ),
    );
    expect(orphanIdentity[0]?.status).toBe("orphan_demo");
    const orphanOrgs = await withUserTransaction(claimsFor(orphan.id), (tx) =>
      tx.execute<{ id: string }>(
        sql`select id from public.organizations`,
        "objects",
      ),
    );
    expect(orphanOrgs).toEqual([]);
    const orphanUpload = await withUserTransaction(claimsFor(orphan.id), (tx) =>
      tx.execute<{ ok: boolean }>(
        sql`select private.can_upload_attachment(${randomUUID()}::text, 10::bigint, 'image/png') as ok`,
        "objects",
      ),
    );
    expect(orphanUpload[0]?.ok).toBe(false);
    const orphanToken = await signIn(orphan.email, orphan.password);
    const orphanStorage = await directStorageUpload(orphanToken, randomUUID());
    expect(orphanStorage.ok).toBe(false);

    // Marker/registry disagreement (marker matches a different assignment).
    const mismatchHashes = {
      tokenHash: randomUUID().replaceAll("-", "").padEnd(64, "a").slice(0, 64),
      ipHash: randomUUID().replaceAll("-", "").padEnd(64, "b").slice(0, 64),
    };
    const mismatchClaimed = await claimDemoSlot(mismatchHashes);
    const mismatchUser = await createAdminAuthUser({
      label: "mismatch",
      appMetadata: {
        tcktr_demo: true,
        demo_assignment_id: run.uuid(),
        demo_persona: "customer",
      },
    });
    await postgres.query(
      "update private.demo_assignments set customer_user_id = $2 where id = $1",
      [mismatchClaimed.assignmentId, mismatchUser.id],
    );
    expect(await statusOf(mismatchUser.id)).toBe("mismatch_demo");
    const mismatchScope = await postgres.query<{ ok: boolean }>(
      "select private.user_org_scope_ok($1::uuid, $2::uuid) as ok",
      [mismatchUser.id, run.uuid()],
    );
    expect(mismatchScope.rows[0]?.ok).toBe(false);
    const mismatchOrgs = await withUserTransaction(
      claimsFor(mismatchUser.id),
      (tx) =>
        tx.execute<{ id: string }>(
          sql`select id from public.organizations`,
          "objects",
        ),
    );
    expect(mismatchOrgs).toEqual([]);

    // Registration rejects a mismatched marker without writing the registry.
    const mismatchHashes2 = {
      tokenHash: randomUUID().replaceAll("-", "").padEnd(64, "c").slice(0, 64),
      ipHash: randomUUID().replaceAll("-", "").padEnd(64, "d").slice(0, 64),
    };
    const claimed2 = await claimDemoSlot(mismatchHashes2);
    const wrongMarker = await createAdminAuthUser({
      label: "wrong-marker",
      appMetadata: {
        tcktr_demo: true,
        demo_assignment_id: claimed2.assignmentId,
        demo_persona: "agent",
      },
    });
    await expect(
      registerDemoPersonaIdentity({
        assignmentId: claimed2.assignmentId,
        persona: "customer",
        userId: wrongMarker.id,
      }),
    ).rejects.toThrow();
    const notRegistered = await postgres.query<{
      customer_user_id: string | null;
    }>("select customer_user_id from private.demo_assignments where id = $1", [
      claimed2.assignmentId,
    ]);
    expect(notRegistered.rows[0]?.customer_user_id).toBeNull();

    // Legacy mapped identity: registry relationship with no admin marker.
    const legacy = await run.createConfirmedUser("legacy-unmarked");
    const legacyClaim = await claimDemoSlot({
      tokenHash: randomUUID().replaceAll("-", "").padEnd(64, "e").slice(0, 64),
      ipHash: randomUUID().replaceAll("-", "").padEnd(64, "f").slice(0, 64),
    });
    await postgres.query(
      "update private.demo_assignments set customer_user_id = $2, state = 'active' where id = $1",
      [legacyClaim.assignmentId, legacy.id],
    );
    expect(await statusOf(legacy.id)).toBe("legacy_demo");
    const legacyIdentity = await withUserTransaction(
      claimsFor(legacy.id),
      (tx) =>
        tx.execute<{ status: string }>(
          sql`select status from private.demo_current_identity()`,
          "objects",
        ),
    );
    expect(legacyIdentity[0]?.status).toBe("legacy_demo");
    const legacyOrgs = await withUserTransaction(claimsFor(legacy.id), (tx) =>
      tx.execute<{ id: string }>(
        sql`select id from public.organizations`,
        "objects",
      ),
    );
    expect(legacyOrgs).toEqual([]);
    const legacyScope = await postgres.query<{ ok: boolean }>(
      "select private.user_org_scope_ok($1::uuid, $2::uuid) as ok",
      [legacy.id, run.uuid()],
    );
    expect(legacyScope.rows[0]?.ok).toBe(false);

    // A marker placed only in user_metadata is not authority.
    const userMetadataOnly = await createAdminAuthUser({
      label: "user-metadata-only",
      userMetadata: {
        tcktr_demo: true,
        demo_assignment_id: run.uuid(),
        demo_persona: "customer",
      },
    });
    expect(await statusOf(userMetadataOnly.id)).toBe("real");
    expect(
      await postgres.query("select private.is_demo_user($1::uuid) as demo", [
        userMetadataOnly.id,
      ]),
    ).toMatchObject({
      rows: [{ demo: false }],
    });
  });

  it("preserves duplicate-email users and verifies marker ownership instead of email discovery", async () => {
    const claimed = await claimDemoSlot({
      tokenHash: randomUUID().replaceAll("-", "").padEnd(64, "1").slice(0, 64),
      ipHash: randomUUID().replaceAll("-", "").padEnd(64, "2").slice(0, 64),
    });
    const existing = await createAdminAuthUser({
      label: "duplicate-existing",
      userMetadata: { full_name: "Pre-existing Person" },
    });
    // Set the exact deterministic email by creating the user directly with it.
    const duplicateEmail = `demo-${claimed.assignmentId}-agent@demo.invalid`;
    const created = await admin.auth.admin.createUser({
      email: duplicateEmail,
      password: `E2e!${randomUUID()}`,
      email_confirm: true,
      user_metadata: { full_name: "Pre-existing Person" },
    });
    expect(created.error).toBeNull();
    const preExistingId = created.data.user!.id;
    run.trackAuthUser(preExistingId);
    const before = await admin.auth.admin.getUserById(preExistingId);
    expect(before.error).toBeNull();

    const error = await createDemoAuthUser({
      assignmentId: claimed.assignmentId,
      persona: "agent",
    }).catch((caught: unknown) => caught);
    expect(error).toBeInstanceOf(DemoAuthUserError);
    expect((error as DemoAuthUserError).code).toBe("duplicate_email");
    const after = await admin.auth.admin.getUserById(preExistingId);
    expect(after.data.user?.email).toBe(duplicateEmail);
    expect(after.data.user?.app_metadata?.tcktr_demo).toBeUndefined();
    expect(after.data.user?.user_metadata).toMatchObject({
      full_name: "Pre-existing Person",
    });
    expect(after.data.user?.user_metadata?.tcktr_demo).toBeUndefined();
    expect(existing.id).not.toBe(preExistingId);

    const customer = await createMarkedDemoPersona({
      run,
      assignmentId: claimed.assignmentId,
      persona: "customer",
    });
    const outcome = await purgeDemoAssignment(claimed.assignmentId);
    expect(outcome.status).not.toBe("preflight_failed");
    const stillThere = await admin.auth.admin.getUserById(preExistingId);
    expect(stillThere.error).toBeNull();
    expect(stillThere.data.user?.id).toBe(preExistingId);
    const customerAfter = await admin.auth.admin.getUserById(customer.id);
    expect(customerAfter.error || !customerAfter.data.user).toBeTruthy();
  });
});

describe("demo purge preflight preserves legacy unmarked identities", () => {
  it("fails closed on a legacy mapped/unmarked registered persona and leaves Auth and domain untouched", async () => {
    const seeded = await seedActiveDemoAssignment(run, "legacy-purge");
    await postgres.query(
      `update auth.users
          set raw_app_meta_data = raw_app_meta_data - 'tcktr_demo'
            - 'demo_assignment_id' - 'demo_persona'
        where id = $1`,
      [seeded.owner.id],
    );
    expect(await statusOf(seeded.owner.id)).toBe("legacy_demo");

    const outcome = await purgeDemoAssignment(seeded.assignmentId);
    expect(outcome.status).toBe("preflight_failed");
    if (outcome.status === "preflight_failed") {
      expect(outcome.failedChecks).toContain("persona_marker_mismatch");
    }
    const ownerStill = await admin.auth.admin.getUserById(seeded.owner.id);
    expect(ownerStill.error).toBeNull();
    const orgStill = await postgres.query<{ total: number }>(
      "select count(*)::int as total from public.organizations where id = $1",
      [seeded.organizationId],
    );
    expect(orgStill.rows[0]?.total).toBe(1);
    const assignment = await postgres.query<{ state: string }>(
      "select state from private.demo_assignments where id = $1",
      [seeded.assignmentId],
    );
    expect(assignment.rows[0]?.state).toBe("purging");
    const preflight = await runDemoPurgePreflight(seeded.assignmentId);
    expect(preflight.ok).toBe(false);
    expect(preflight.failedChecks).toContain("persona_marker_mismatch");

    // Restore marker so suite cleanup can purge this fixture.
    await postgres.query(
      `update auth.users
          set raw_app_meta_data = raw_app_meta_data || $2::jsonb
        where id = $1`,
      [
        seeded.owner.id,
        JSON.stringify({
          tcktr_demo: true,
          demo_assignment_id: seeded.assignmentId,
          demo_persona: "owner",
        }),
      ],
    );
  });
});
