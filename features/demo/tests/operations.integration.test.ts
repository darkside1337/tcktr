import { createHash, randomUUID } from "node:crypto";
import pg from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createIntegrationRun } from "@/tests/support/integration-run";
import { requiredEnv } from "@/tests/support/env";
import { claimsFor, sqlState } from "@/tests/support/attachments";
import { updateOrganization } from "@/features/organizations/mutations";
import {
  beginDemoPurge,
  claimDemoSlot,
  completeDemoPurge,
  listDueDemoAssignments,
  purgeDemoDomain,
  reapStaleDemoProvisioning,
  resolveDemoAssignment,
  retireDemoAssignment,
  runDemoPurgePreflight,
  seedAndActivateDemoAssignment,
  touchDemoAssignment,
} from "@/features/demo/server/assignments";
import { purgeDemoAssignment } from "@/features/demo/server/purge";
import {
  createMarkedDemoPersona,
  withDemoFixtureTriggersDisabled,
} from "./demo-fixtures";

const directDatabaseUrl = requiredEnv("DIRECT_DATABASE_URL");
const appDatabaseUrl = requiredEnv("DATABASE_URL");
const run = createIntegrationRun("demo-operations");

function hash(value: string): string {
  return createHash("sha256").update(value).digest("hex");
}

function freshHashes() {
  return {
    tokenHash: hash(`token:${randomUUID()}`),
    ipHash: hash(`ip:${randomUUID()}`),
  };
}

let postgres: pg.Client;
const seededAssignments: string[] = [];
const directAssignmentIds: string[] = [];

async function cleanupSeeded() {
  for (const id of seededAssignments) {
    await purgeDemoAssignment(id).catch(() => undefined);
  }
  if (seededAssignments.length > 0) {
    await postgres.query(
      "delete from private.demo_assignments where id = any($1::uuid[])",
      [seededAssignments],
    );
  }
  seededAssignments.length = 0;
}

async function cleanupDirect() {
  if (directAssignmentIds.length > 0) {
    await postgres.query(
      "delete from private.demo_assignments where id = any($1::uuid[])",
      [directAssignmentIds],
    );
    directAssignmentIds.length = 0;
  }
}

async function activeDemoCount(): Promise<number> {
  const rows = await postgres.query<{ total: number }>(
    "select count(*)::int as total from private.demo_assignments where state in ('provisioning', 'active')",
  );
  return rows.rows[0]?.total ?? 0;
}

async function insertRegistryAssignment(input: {
  tokenHash: string;
  ipHash: string;
  state: string;
}): Promise<string> {
  const rows = await postgres.query<{ id: string }>(
    `insert into private.demo_assignments (token_hash, ip_hash, state)
     values ($1, $2, $3)
     returning id`,
    [input.tokenHash, input.ipHash, input.state],
  );
  const id = rows.rows[0]!.id;
  directAssignmentIds.push(id);
  return id;
}

type ClaimOutcome =
  | { ok: true; assignmentId: string; tokenHash: string }
  | { ok: false; code?: string; message: string };

async function claimOnOwnConnection(
  tokenHash: string,
  ipHash: string,
): Promise<ClaimOutcome> {
  const client = new pg.Client({ connectionString: appDatabaseUrl });
  await client.connect();
  try {
    await client.query("begin");
    await client.query("set local role tcktr_app");
    const result = await client.query<{
      assignment_id: string;
      token_hash: string;
    }>(
      "select assignment_id, token_hash from private.demo_claim_slot($1, $2)",
      [tokenHash, ipHash],
    );
    await client.query("commit");
    return {
      ok: true,
      assignmentId: result.rows[0]!.assignment_id,
      tokenHash: result.rows[0]!.token_hash,
    };
  } catch (error) {
    await client.query("rollback").catch(() => undefined);
    const failure = error as { code?: string; message?: string };
    return {
      ok: false,
      code: failure.code,
      message: failure.message ?? String(error),
    };
  } finally {
    await client.end();
  }
}

async function seedAssignment(label: string) {
  const hashes = freshHashes();
  const claimed = await claimDemoSlot(hashes);
  seededAssignments.push(claimed.assignmentId);
  const maya = await createMarkedDemoPersona({
    run,
    assignmentId: claimed.assignmentId,
    persona: "customer",
  });
  const jordan = await createMarkedDemoPersona({
    run,
    assignmentId: claimed.assignmentId,
    persona: "agent",
  });
  const priya = await createMarkedDemoPersona({
    run,
    assignmentId: claimed.assignmentId,
    persona: "owner",
  });
  const activation = await seedAndActivateDemoAssignment({
    assignmentId: claimed.assignmentId,
    personaUserIds: {
      customer: maya.id,
      agent: jordan.id,
      owner: priya.id,
    },
  });
  run.trackOrganization(activation.organizationId);
  return {
    ...hashes,
    ...claimed,
    ...activation,
    maya,
    jordan,
    priya,
  };
}

beforeAll(async () => {
  postgres = new pg.Client({ connectionString: directDatabaseUrl });
  await postgres.connect();
});

afterAll(async () => {
  try {
    await cleanupSeeded();
    await cleanupDirect();
  } finally {
    await run.cleanup({ db: postgres });
    await postgres?.end();
  }
});

describe("showcase claim capacity and per-IP ledger", () => {
  it("allows exactly one of two concurrent claims to take the last global slot", async () => {
    await cleanupSeeded();
    await cleanupDirect();
    const base = await activeDemoCount();
    expect(base).toBeLessThanOrEqual(7);
    const fillCount = 7 - base;
    const fillerIds: string[] = [];
    for (let index = 0; index < fillCount; index += 1) {
      const hashes = freshHashes();
      fillerIds.push(
        await insertRegistryAssignment({
          ...hashes,
          state: "active",
        }),
      );
    }
    expect(await activeDemoCount()).toBe(7);

    const first = freshHashes();
    const second = freshHashes();
    const outcomes = await Promise.all([
      claimOnOwnConnection(first.tokenHash, first.ipHash),
      claimOnOwnConnection(second.tokenHash, second.ipHash),
    ]);
    const winners = outcomes.filter(
      (outcome): outcome is Extract<ClaimOutcome, { ok: true }> => outcome.ok,
    );
    const losers = outcomes.filter(
      (outcome): outcome is Extract<ClaimOutcome, { ok: false }> => !outcome.ok,
    );
    expect(winners).toHaveLength(1);
    expect(losers).toHaveLength(1);
    expect(losers[0]?.code).toBe("53000");
    expect(losers[0]?.message).toContain("demo_capacity_reached");
    if (winners[0]) {
      directAssignmentIds.push(winners[0].assignmentId);
    }
    expect(await activeDemoCount()).toBe(8);

    const ledger = await postgres.query<{ total: number }>(
      `select count(*)::int as total from private.demo_issuance
        where ip_hash = any($1::text[])`,
      [[first.ipHash, second.ipHash]],
    );
    expect(ledger.rows[0]?.total).toBe(1);

    await cleanupDirect();
    await cleanupSeeded();
    expect(await activeDemoCount()).toBe(base);
  });

  it("serialises per-IP issuance so only the tenth slot is granted under concurrency", async () => {
    await cleanupSeeded();
    await cleanupDirect();
    const base = await activeDemoCount();
    expect(base).toBeLessThanOrEqual(6);
    const fillCount = 6 - base;
    for (let index = 0; index < fillCount; index += 1) {
      await insertRegistryAssignment({
        ...freshHashes(),
        state: "active",
      });
    }

    const targetIp = hash(`ip:${randomUUID()}`);
    const prior = await insertRegistryAssignment({
      tokenHash: hash(`token:${randomUUID()}`),
      ipHash: targetIp,
      state: "purged",
    });
    await postgres.query(
      `insert into private.demo_issuance (ip_hash, assignment_id, issued_at)
       select $1, $2, now() - interval '10 minutes' - (g || ' seconds')::interval
         from generate_series(0, 8) as g`,
      [targetIp, prior],
    );

    const first = {
      tokenHash: hash(`token:${randomUUID()}`),
      ipHash: targetIp,
    };
    const second = {
      tokenHash: hash(`token:${randomUUID()}`),
      ipHash: targetIp,
    };
    const outcomes = await Promise.all([
      claimOnOwnConnection(first.tokenHash, targetIp),
      claimOnOwnConnection(second.tokenHash, targetIp),
    ]);
    const winners = outcomes.filter(
      (outcome): outcome is Extract<ClaimOutcome, { ok: true }> => outcome.ok,
    );
    const losers = outcomes.filter(
      (outcome): outcome is Extract<ClaimOutcome, { ok: false }> => !outcome.ok,
    );
    expect(winners).toHaveLength(1);
    expect(losers).toHaveLength(1);
    expect(losers[0]?.code).toBe("53000");
    expect(losers[0]?.message).toContain("demo_ip_limit_reached");
    if (winners[0]) {
      directAssignmentIds.push(winners[0].assignmentId);
    }

    const ledger = await postgres.query<{ total: number }>(
      "select count(*)::int as total from private.demo_issuance where ip_hash = $1",
      [targetIp],
    );
    expect(ledger.rows[0]?.total).toBe(10);
    const admitted = await postgres.query<{ total: number }>(
      `select count(*)::int as total from private.demo_assignments
        where token_hash = any($1::text[])`,
      [[first.tokenHash, second.tokenHash]],
    );
    expect(admitted.rows[0]?.total).toBe(1);

    await cleanupDirect();
    await cleanupSeeded();
    expect(await activeDemoCount()).toBe(base);
  });
});

describe("showcase resolve, retire and purge lifecycle", () => {
  it("resolves only active unexpired tokens and bounds idle touch to absolute expiry", async () => {
    const seeded = await seedAssignment("resolve");
    const resolved = await resolveDemoAssignment({
      tokenHash: seeded.tokenHash,
    });
    expect(resolved).not.toBeNull();
    expect(resolved?.assignmentId).toBe(seeded.assignmentId);
    expect(resolved?.organizationId).toBe(seeded.organizationId);
    expect(resolved?.organizationSlug).toBe(seeded.organizationSlug);
    expect(resolved?.personaUserIds).toEqual({
      customer: seeded.maya.id,
      agent: seeded.jordan.id,
      owner: seeded.priya.id,
    });

    const expiresAt = new Date(Date.now() + 10 * 60_000);
    const oldIdle = new Date(Date.now() + 60_000);
    await postgres.query(
      `update private.demo_assignments
          set idle_expires_at = $2, expires_at = $3
        where id = $1`,
      [seeded.assignmentId, oldIdle, expiresAt],
    );
    const before = await resolveDemoAssignment({
      tokenHash: seeded.tokenHash,
    });
    const touched = await touchDemoAssignment(seeded.tokenHash);
    expect(before).not.toBeNull();
    expect(touched).not.toBeNull();
    expect(Date.parse(touched!.idleExpiresAt)).toBeGreaterThan(
      Date.parse(before!.idleExpiresAt),
    );
    expect(Date.parse(touched!.idleExpiresAt)).toBeLessThanOrEqual(
      Date.parse(touched!.expiresAt),
    );

    await postgres.query(
      `update private.demo_assignments
          set idle_expires_at = now() - interval '2 minutes',
              expires_at = now() - interval '1 minute'
        where id = $1`,
      [seeded.assignmentId],
    );
    expect(
      await resolveDemoAssignment({ tokenHash: seeded.tokenHash }),
    ).toBeNull();
    expect(await touchDemoAssignment(seeded.tokenHash)).toBeNull();
    const due = await listDueDemoAssignments(100);
    expect(
      due.find((entry) => entry.assignmentId === seeded.assignmentId),
    ).toMatchObject({ state: "active", reason: "expired" });

    expect(
      await resolveDemoAssignment({ tokenHash: hash("unknown") }),
    ).toBeNull();
    expect(
      await resolveDemoAssignment({ tokenHash: "not-a-token-hash" }),
    ).toBeNull();
    expect(await retireDemoAssignment(hash("unknown"))).toBeNull();
    expect(await retireDemoAssignment("not-a-token-hash")).toBeNull();
  });

  it("transitions retire -> begin purge -> preflight -> purge domain -> complete and is idempotent", async () => {
    await cleanupDirect();
    const seeded = await seedAssignment("purge");
    const avatarPath = `${seeded.maya.id}/${run.uuid()}`;
    const attachmentId = run.uuid();
    await withDemoFixtureTriggersDisabled(postgres, async () => {
      await postgres.query(
        "update public.profiles set avatar_path = $2 where id = $1",
        [seeded.maya.id, avatarPath],
      );
      await postgres.query(
        `insert into public.message_attachments
           (id, organization_id, message_id, uploaded_by, storage_path,
            original_filename, content_type, size_bytes, status)
         values ($1, $2, null, $3, $4::text, 'receipt.pdf', 'application/pdf', 128, 'pending')`,
        [attachmentId, seeded.organizationId, seeded.maya.id, attachmentId],
      );
    });
    await postgres.query(
      `insert into private.rate_limit_counters (user_id, bucket, window_start, count)
       values ($1, 'tickets', now(), 1)`,
      [seeded.maya.id],
    );

    expect(await activeDemoCount()).toBeGreaterThanOrEqual(1);
    const retired = await retireDemoAssignment(seeded.tokenHash);
    expect(retired).toEqual({
      assignmentId: seeded.assignmentId,
      state: "purging",
    });
    expect(await retireDemoAssignment(seeded.tokenHash)).toEqual(retired);
    expect(
      await resolveDemoAssignment({ tokenHash: seeded.tokenHash }),
    ).toBeNull();

    const snapshot = await beginDemoPurge(seeded.assignmentId);
    expect(snapshot.state).toBe("purging");
    expect(snapshot.purgingStartedAt).not.toBeNull();
    expect(snapshot.organizationIds).toEqual([seeded.organizationId]);
    expect(snapshot.attachmentPaths).toEqual([attachmentId]);
    expect(snapshot.avatarPaths).toEqual([avatarPath]);
    const snapshotAgain = await beginDemoPurge(seeded.assignmentId);
    expect(snapshotAgain.organizationIds).toEqual(snapshot.organizationIds);
    expect(snapshotAgain.attachmentPaths).toEqual(snapshot.attachmentPaths);
    expect(snapshotAgain.avatarPaths).toEqual(snapshot.avatarPaths);

    const preflight = await runDemoPurgePreflight(seeded.assignmentId);
    expect(preflight).toMatchObject({
      assignmentId: seeded.assignmentId,
      ok: true,
      state: "purging",
      failedChecks: [],
    });
    expect(preflight.attachmentPaths).toEqual([attachmentId]);
    expect(preflight.avatarPaths).toEqual([avatarPath]);

    const domain = await purgeDemoDomain(seeded.assignmentId);
    expect(domain).toMatchObject({
      assignmentId: seeded.assignmentId,
      state: "purging",
    });
    expect(Number.isNaN(Date.parse(domain.domainPurgedAt))).toBe(false);

    for (const [sqlText, params] of [
      [
        "select count(*)::int as total from public.organizations where id = $1",
        [seeded.organizationId],
      ],
      [
        "select count(*)::int as total from public.organization_slugs where organization_id = $1",
        [seeded.organizationId],
      ],
      [
        "select count(*)::int as total from public.memberships where organization_id = $1",
        [seeded.organizationId],
      ],
      [
        "select count(*)::int as total from public.tickets where organization_id = $1",
        [seeded.organizationId],
      ],
      [
        "select count(*)::int as total from public.messages where organization_id = $1",
        [seeded.organizationId],
      ],
      [
        "select count(*)::int as total from public.audit_events where organization_id = $1",
        [seeded.organizationId],
      ],
      [
        "select count(*)::int as total from public.notifications where organization_id = $1",
        [seeded.organizationId],
      ],
      [
        "select count(*)::int as total from public.message_attachments where organization_id = $1",
        [seeded.organizationId],
      ],
      [
        "select count(*)::int as total from public.profiles where id = any($1::uuid[])",
        [[seeded.maya.id, seeded.jordan.id, seeded.priya.id]],
      ],
      [
        "select count(*)::int as total from private.ticket_revisions where organization_id = $1",
        [seeded.organizationId],
      ],
      [
        "select count(*)::int as total from private.rate_limit_counters where user_id = any($1::uuid[])",
        [[seeded.maya.id]],
      ],
    ] as Array<[string, unknown[]]>) {
      const result = await postgres.query<{ total: number }>(sqlText, params);
      expect(result.rows[0]?.total, sqlText).toBe(0);
    }

    const mid = await postgres.query<{
      state: string;
      domain_purged_at: Date | null;
      snapshot_captured: boolean;
      customer_user_id: string | null;
    }>(
      `select state, domain_purged_at, snapshot_captured, customer_user_id
         from private.demo_assignments where id = $1`,
      [seeded.assignmentId],
    );
    expect(mid.rows[0]?.state).toBe("purging");
    expect(mid.rows[0]?.domain_purged_at).not.toBeNull();
    expect(mid.rows[0]?.snapshot_captured).toBe(true);
    expect(mid.rows[0]?.customer_user_id).toBe(seeded.maya.id);

    const completed = await completeDemoPurge(seeded.assignmentId);
    expect(completed.state).toBe("purged");
    expect(Number.isNaN(Date.parse(completed.purgedAt))).toBe(false);
    expect(completed.organizationIds).toEqual(snapshot.organizationIds);
    expect(completed.attachmentPaths).toEqual(snapshot.attachmentPaths);
    expect(completed.avatarPaths).toEqual(snapshot.avatarPaths);
    const completedAgain = await completeDemoPurge(seeded.assignmentId);
    expect(completedAgain).toEqual(completed);
    expect(await retireDemoAssignment(seeded.tokenHash)).toBeNull();
  });

  it("reaps stale provisioning assignments and leaves fresh provisioning alone", async () => {
    const staleHashes = freshHashes();
    const freshHashesValue = freshHashes();
    const stale = await claimDemoSlot(staleHashes);
    const fresh = await claimDemoSlot(freshHashesValue);
    seededAssignments.push(stale.assignmentId, fresh.assignmentId);
    await postgres.query(
      "update private.demo_assignments set created_at = now() - interval '6 minutes' where id = $1",
      [stale.assignmentId],
    );

    const dueBefore = await listDueDemoAssignments(100);
    expect(
      dueBefore.find((entry) => entry.assignmentId === stale.assignmentId),
    ).toMatchObject({ state: "provisioning", reason: "stale_provisioning" });
    expect(
      dueBefore.find((entry) => entry.assignmentId === fresh.assignmentId),
    ).toBeUndefined();

    const reaped = await reapStaleDemoProvisioning(100);
    expect(reaped).toContainEqual({
      assignmentId: stale.assignmentId,
      state: "purging",
    });
    expect(
      reaped.find((entry) => entry.assignmentId === fresh.assignmentId),
    ).toBeUndefined();
    const states = await postgres.query<{ id: string; state: string }>(
      "select id, state from private.demo_assignments where id = any($1::uuid[]) order by id",
      [[stale.assignmentId, fresh.assignmentId]],
    );
    expect(
      states.rows.find((row) => row.id === stale.assignmentId)?.state,
    ).toBe("purging");
    expect(
      states.rows.find((row) => row.id === fresh.assignmentId)?.state,
    ).toBe("provisioning");

    const dueAfter = await listDueDemoAssignments(100);
    expect(
      dueAfter.find((entry) => entry.assignmentId === stale.assignmentId),
    ).toMatchObject({ state: "purging", reason: "purging" });
    const preflight = await runDemoPurgePreflight(stale.assignmentId);
    expect(preflight.ok).toBe(true);
    await purgeDemoDomain(stale.assignmentId);
    const purged = await completeDemoPurge(stale.assignmentId);
    expect(purged.state).toBe("purged");
    expect(purged.organizationIds).toEqual([]);
  });
});

describe("showcase seed and activate atomicity", () => {
  it("leaves the assignment provisioning and writes nothing when a registered persona profile is unavailable", async () => {
    const hashes = freshHashes();
    const claimed = await claimDemoSlot(hashes);
    seededAssignments.push(claimed.assignmentId);
    const customerId = (
      await createMarkedDemoPersona({
        run,
        assignmentId: claimed.assignmentId,
        persona: "customer",
      })
    ).id;
    const agentId = (
      await createMarkedDemoPersona({
        run,
        assignmentId: claimed.assignmentId,
        persona: "agent",
      })
    ).id;
    const ownerId = (
      await createMarkedDemoPersona({
        run,
        assignmentId: claimed.assignmentId,
        persona: "owner",
      })
    ).id;
    await postgres.query(
      "insert into public.profiles (id, display_name) values ($1, 'Existing Persona')",
      [agentId],
    );
    run.trackProfile(agentId);
    const existingOrganizations = await postgres.query<{ id: string }>(
      "select id from public.organizations",
    );
    const baselineOrganizationIds = existingOrganizations.rows.map(
      (row) => row.id,
    );
    const conflict = await seedAndActivateDemoAssignment({
      assignmentId: claimed.assignmentId,
      personaUserIds: {
        customer: customerId,
        agent: agentId,
        owner: ownerId,
      },
    }).catch((error: unknown) => error);
    expect(sqlState(conflict)).toBe("23514");

    const newOrganizations = await postgres.query<{ total: number }>(
      "select count(*)::int as total from public.organizations where not (id = any($1::uuid[]))",
      [baselineOrganizationIds],
    );
    expect(newOrganizations.rows[0]?.total).toBe(0);
    const assignment = await postgres.query<{ state: string }>(
      "select state from private.demo_assignments where id = $1",
      [claimed.assignmentId],
    );
    expect(assignment.rows[0]?.state).toBe("provisioning");
    const profiles = await postgres.query<{ total: number }>(
      "select count(*)::int as total from public.profiles where id = any($1::uuid[])",
      [[customerId, ownerId]],
    );
    expect(profiles.rows[0]?.total).toBe(0);

    const duplicate = await seedAndActivateDemoAssignment({
      assignmentId: claimed.assignmentId,
      personaUserIds: {
        customer: customerId,
        agent: customerId,
        owner: ownerId,
      },
    }).catch((error: unknown) => error);
    expect(sqlState(duplicate)).toBe("22023");
  });

  it("rejects seeding when persona identities were not registered with matching markers", async () => {
    const hashes = freshHashes();
    const claimed = await claimDemoSlot(hashes);
    seededAssignments.push(claimed.assignmentId);
    const customerId = run.uuid();
    const agentId = run.uuid();
    const ownerId = run.uuid();
    const error = await seedAndActivateDemoAssignment({
      assignmentId: claimed.assignmentId,
      personaUserIds: {
        customer: customerId,
        agent: agentId,
        owner: ownerId,
      },
    }).catch((failure: unknown) => failure);
    expect(sqlState(error)).toBe("23514");
    const assignment = await postgres.query<{ state: string }>(
      "select state from private.demo_assignments where id = $1",
      [claimed.assignmentId],
    );
    expect(assignment.rows[0]?.state).toBe("provisioning");
  });

  it("allocates a free fallback slug after a sandbox renames Harbour Supply", async () => {
    await cleanupSeeded();
    await cleanupDirect();
    const first = await seedAssignment("rename-first");
    expect(first.organizationSlug).toBe("harbour-supply");

    const renamedSlug = run.slug("renamed-harbour");
    const renamed = await updateOrganization(
      claimsFor(first.priya.id),
      first.organizationId,
      {
        name: "Harbour Supply",
        slug: renamedSlug,
        expectedSlug: "harbour-supply",
        expectedName: "Harbour Supply",
      },
    );
    expect(renamed.slugChanged).toBe(true);
    expect(renamed.slug).toBe(renamedSlug);

    const history = await postgres.query<{
      slug: string;
      organization_id: string;
    }>(
      `select slug, organization_id
         from public.organization_slugs
        where organization_id = $1
        order by slug`,
      [first.organizationId],
    );
    expect(history.rows.map((row) => row.slug).sort()).toEqual(
      ["harbour-supply", renamedSlug].sort(),
    );

    const fresh = await seedAssignment("rename-fresh");
    expect(fresh.organizationSlug).not.toBe("harbour-supply");
    expect(fresh.organizationSlug).not.toBe(renamedSlug);
    expect(fresh.organizationSlug).not.toBe(first.organizationSlug);
    expect(fresh.organizationSlug).toMatch(/^harbour-supply-[a-z0-9]+$/);

    const assignments = await postgres.query<{
      id: string;
      state: string;
      organization_id: string;
    }>(
      `select id, state, organization_id
         from private.demo_assignments
        where id = any($1::uuid[])
        order by id`,
      [[first.assignmentId, fresh.assignmentId]],
    );
    expect(assignments.rows).toHaveLength(2);
    expect(assignments.rows.every((row) => row.state === "active")).toBe(true);
    expect(new Set(assignments.rows.map((row) => row.organization_id))).toEqual(
      new Set([first.organizationId, fresh.organizationId]),
    );

    const currentSlugs = await postgres.query<{ slug: string }>(
      `select slug from public.organizations
        where id = any($1::uuid[]) order by slug`,
      [[first.organizationId, fresh.organizationId]],
    );
    expect(currentSlugs.rows.map((row) => row.slug).sort()).toEqual(
      [renamedSlug, fresh.organizationSlug].sort(),
    );
    const registrySlugs = await postgres.query<{ slug: string }>(
      `select slug from public.organization_slugs
        where organization_id = any($1::uuid[]) order by slug`,
      [[first.organizationId, fresh.organizationId]],
    );
    expect(registrySlugs.rows.map((row) => row.slug)).toContain(
      fresh.organizationSlug,
    );
    expect(registrySlugs.rows.map((row) => row.slug)).toContain(
      "harbour-supply",
    );

    await cleanupSeeded();
    const remainingOrgs = await postgres.query<{ total: number }>(
      "select count(*)::int as total from public.organizations where id = any($1::uuid[])",
      [[first.organizationId, fresh.organizationId]],
    );
    expect(remainingOrgs.rows[0]?.total).toBe(0);
    const remainingAssignments = await postgres.query<{ total: number }>(
      "select count(*)::int as total from private.demo_assignments where id = any($1::uuid[])",
      [[first.assignmentId, fresh.assignmentId]],
    );
    expect(remainingAssignments.rows[0]?.total).toBe(0);
  });
});
