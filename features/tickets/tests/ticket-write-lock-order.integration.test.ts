import pg from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createIntegrationRun } from "@/tests/support/integration-run";

// Lock-order coverage for the ticket writes done by P-23 (membership status
// side effects) and P-7 (account deletion) once the statement-level ticket
// revision counter exists. The counter row is taken on the first ticket write
// of a transaction and held to commit, so a function that writes tickets in
// several statements must take every ticket row lock first, in one ordered
// statement, or a concurrent ticket writer can close a wait cycle.
//
// This file deliberately knows nothing about private.ticket_revisions: it must
// be valid (and green) before the counter migration exists. Coordination is a
// deterministic pg_locks probe, never a sleep: a transaction is already
// blocked when the probe sees its ungranted lock. Every transaction sets
// lock_timeout so a lock-order bug surfaces as 40P01/55P03, not a hung test.

const directDatabaseUrl = process.env.DIRECT_DATABASE_URL;
const appDatabaseUrl = process.env.DATABASE_URL;

if (!directDatabaseUrl || !appDatabaseUrl) {
  throw new Error(
    "integration tests need DIRECT_DATABASE_URL and DATABASE_URL; run `pnpm db:start && pnpm db:env`",
  );
}

const run = createIntegrationRun("ticket-write-lock-order");
let postgres: pg.Client;
let slugCounter = 0;

async function seedProfile(displayName: string): Promise<string> {
  const id = run.uuid();
  run.trackProfile(id);
  await postgres.query(
    "insert into public.profiles (id, display_name) values ($1, $2)",
    [id, displayName],
  );
  return id;
}

async function seedOrganization(): Promise<string> {
  slugCounter += 1;
  const id = run.uuid();
  const slug = run.slug(`write-lock-${slugCounter}`);
  run.trackOrganization(id);
  run.track("organization_slugs", slug);
  await postgres.query(
    "insert into public.organizations (id, name, slug) values ($1, $2, $3)",
    [id, `Write lock ${slugCounter}`, slug],
  );
  await postgres.query(
    "insert into public.organization_slugs (slug, organization_id) values ($1, $2)",
    [slug, id],
  );
  return id;
}

async function seedMembership(
  organizationId: string,
  userId: string,
  role: "owner" | "admin" | "agent" | "customer",
): Promise<string> {
  const id = run.uuid();
  run.track("memberships", id);
  await postgres.query(
    `insert into public.memberships (id, organization_id, user_id, role, status)
     values ($1, $2, $3, $4, 'active')`,
    [id, organizationId, userId, role],
  );
  return id;
}

// One statement per batch: the fixtures are only about lock coverage, not
// ticket numbering, and 120 single inserts would dominate the run time.
async function seedTickets(
  organizationId: string,
  customerId: string,
  assigneeId: string,
  count: number,
): Promise<string[]> {
  const result = await postgres.query<{ id: string }>(
    `insert into public.tickets
       (organization_id, customer_user_id, assignee_user_id, subject, status)
     select $1, $2, $3, 'Write lock ticket ' || g, 'open'
       from generate_series(1, $4) as g
     returning id`,
    [organizationId, customerId, assigneeId, count],
  );
  const ids = result.rows.map((row) => row.id);
  for (const id of ids) run.track("tickets", id);
  return ids;
}

function latestId(ids: readonly string[]): string {
  return [...ids].sort().at(-1)!;
}

type ProbeClient = { client: pg.Client; pid: number; name: string };

async function connect(
  name: string,
  connectionString?: string,
): Promise<ProbeClient> {
  const scopedName = `${name}-${run.id}`;
  const client = new pg.Client({
    connectionString: connectionString ?? directDatabaseUrl,
  });
  await client.connect();
  const pidResult = await client.query<{ pid: number }>(
    "select pg_backend_pid() as pid",
  );
  await client.query("select set_config('application_name', $1, false)", [
    scopedName,
  ]);
  return { client, pid: pidResult.rows[0].pid, name: scopedName };
}

async function begin(client: pg.Client): Promise<void> {
  await client.query("begin");
  await client.query("set local lock_timeout = '5s'");
}

// The delete tests call the definer the way the app does: a transaction-local
// role and verified claims, no user-id argument.
async function beginAsUser(client: pg.Client, userId: string): Promise<void> {
  await begin(client);
  await client.query(
    `select set_config('role', 'tcktr_app', true),
            set_config('request.jwt.claims', $1, true),
            set_config('request.jwt.claim.sub', $2, true)`,
    [JSON.stringify({ sub: userId, role: "authenticated" }), userId],
  );
}

// Poll the server's lock table until the target backend (identified by PID and
// run-scoped application name) has an ungranted lock. The transaction is
// already blocked by then, so the probe observes the ordering row locks
// enforce; it never creates one.
async function waitUntilWaiting(
  observer: pg.Client,
  target: ProbeClient,
): Promise<void> {
  await expect
    .poll(
      async () => {
        const result = await observer.query(
          `select 1
             from pg_locks l
             join pg_stat_activity a on a.pid = l.pid
            where a.pid = $1
              and a.application_name = $2
              and not l.granted
            limit 1`,
          [target.pid, target.name],
        );
        return result.rowCount === 1;
      },
      {
        timeout: 10_000,
        interval: 10,
        message: `${target.name} (pid ${target.pid}) never waited on a lock`,
      },
    )
    .toBe(true);
}

function hold<T>(promise: Promise<T>): Promise<T> {
  void promise.catch(() => undefined);
  return promise;
}

async function settle(
  ...promises: Array<Promise<unknown> | undefined>
): Promise<void> {
  await Promise.allSettled(
    promises.filter(
      (promise): promise is Promise<unknown> => promise !== undefined,
    ),
  );
}

async function failAfterWaiting(
  observer: pg.Client,
  target: ProbeClient,
): Promise<void> {
  await waitUntilWaiting(observer, target);
  throw new Error("probe failed");
}

type Settled = PromiseSettledResult<unknown>;

function failureCode(result: Settled): string | null {
  if (result.status === "fulfilled") return null;
  const code = (result.reason as { code?: unknown } | null)?.code;
  return typeof code === "string" ? code : String(result.reason);
}

function expectNoLockFailure(result: Settled, label: string): void {
  const code = failureCode(result);
  expect(code, `${label} failed with ${code}`).toBeNull();
}

async function finish(client: pg.Client, result: Settled): Promise<void> {
  if (result.status === "fulfilled") {
    await client.query("commit");
  } else {
    await client.query("rollback");
  }
}

// Commit (or roll back) as soon as `work` settles. Waiting for the other
// transaction before releasing would turn ordinary serialisation into a
// harness-made lock timeout.
async function releaseWhenDone(
  client: pg.Client,
  work: Promise<unknown>,
): Promise<unknown> {
  try {
    const value = await work;
    await client.query("commit");
    return value;
  } catch (error) {
    await client.query("rollback").catch(() => undefined);
    throw error;
  }
}

async function countAssigned(ids: readonly string[]): Promise<number> {
  const result = await postgres.query<{ count: number }>(
    `select count(*)::int as count
       from public.tickets
      where id = any($1::uuid[]) and assignee_user_id is not null`,
    [ids],
  );
  return result.rows[0].count;
}

beforeAll(async () => {
  postgres = new pg.Client({ connectionString: directDatabaseUrl });
  await postgres.connect();
});

afterAll(async () => {
  try {
    await run.cleanup({ db: postgres });
  } finally {
    await postgres?.end();
  }
});

describe("membership suspension ticket lock order", () => {
  it("suspends a member with 51 assigned tickets while a late ticket is updated without a deadlock", async () => {
    const organizationId = await seedOrganization();
    const staffId = await seedProfile("Suspend staff");
    const customerId = await seedProfile("Suspend customer");
    const membershipId = await seedMembership(organizationId, staffId, "agent");
    await seedMembership(organizationId, customerId, "customer");
    const ticketIds = await seedTickets(
      organizationId,
      customerId,
      staffId,
      51,
    );
    const lateTicketId = latestId(ticketIds);

    const suspender = await connect("write-lock-suspend-a");
    const updater = await connect("write-lock-suspend-b");
    const observer = await connect("write-lock-suspend-observer");

    let suspend: Promise<pg.QueryResult> | undefined;
    try {
      await begin(updater.client);
      await updater.client.query(
        "select 1 from public.tickets where id = $1 for update",
        [lateTicketId],
      );

      await begin(suspender.client);
      suspend = hold(
        suspender.client.query(
          "update public.memberships set status = 'suspended' where id = $1",
          [membershipId],
        ),
      );
      await waitUntilWaiting(observer.client, suspender);

      const update = releaseWhenDone(
        updater.client,
        updater.client.query(
          "update public.tickets set updated_at = now() where id = $1",
          [lateTicketId],
        ),
      );
      const [suspendResult, updateResult] = await Promise.allSettled([
        suspend,
        update,
      ]);
      expectNoLockFailure(suspendResult, "suspension");
      expectNoLockFailure(updateResult, "late ticket update");
      await finish(suspender.client, suspendResult);

      expect(await countAssigned(ticketIds)).toBe(0);
    } finally {
      await updater.client.query("rollback").catch(() => undefined);
      await settle(suspend);
      await suspender.client.query("rollback").catch(() => undefined);
      await Promise.all([
        suspender.client.end(),
        updater.client.end(),
        observer.client.end(),
      ]);
    }
  });

  it("suspends a member with 120 assigned tickets across several cursor batches without a deadlock", async () => {
    const organizationId = await seedOrganization();
    const staffId = await seedProfile("Suspend batch staff");
    const customerId = await seedProfile("Suspend batch customer");
    const membershipId = await seedMembership(organizationId, staffId, "agent");
    await seedMembership(organizationId, customerId, "customer");
    const ticketIds = await seedTickets(
      organizationId,
      customerId,
      staffId,
      120,
    );
    const lateTicketId = latestId(ticketIds);

    const suspender = await connect("write-lock-suspend-batches-a");
    const updater = await connect("write-lock-suspend-batches-b");
    const observer = await connect("write-lock-suspend-batches-observer");

    let suspend: Promise<pg.QueryResult> | undefined;
    try {
      await begin(updater.client);
      await updater.client.query(
        "select 1 from public.tickets where id = $1 for update",
        [lateTicketId],
      );

      await begin(suspender.client);
      suspend = hold(
        suspender.client.query(
          "update public.memberships set status = 'suspended' where id = $1",
          [membershipId],
        ),
      );
      await waitUntilWaiting(observer.client, suspender);

      const update = releaseWhenDone(
        updater.client,
        updater.client.query(
          "update public.tickets set updated_at = now() where id = $1",
          [lateTicketId],
        ),
      );
      const [suspendResult, updateResult] = await Promise.allSettled([
        suspend,
        update,
      ]);
      expectNoLockFailure(suspendResult, "suspension");
      expectNoLockFailure(updateResult, "late ticket update");
      await finish(suspender.client, suspendResult);

      expect(await countAssigned(ticketIds)).toBe(0);
    } finally {
      await updater.client.query("rollback").catch(() => undefined);
      await settle(suspend);
      await suspender.client.query("rollback").catch(() => undefined);
      await Promise.all([
        suspender.client.end(),
        updater.client.end(),
        observer.client.end(),
      ]);
    }
  });

  it("ignores a decoy blocked session with the old unscoped name and waits for the actual target pid", async () => {
    const organizationId = await seedOrganization();
    const staffId = await seedProfile("Decoy probe staff");
    const customerId = await seedProfile("Decoy probe customer");
    await seedMembership(organizationId, staffId, "agent");
    await seedMembership(organizationId, customerId, "customer");
    const [targetTicketId] = await seedTickets(
      organizationId,
      customerId,
      staffId,
      1,
    );
    const [decoyRowId] = await seedTickets(
      organizationId,
      customerId,
      staffId,
      1,
    );

    const holder = await connect("decoy-holder");
    const decoy = await connect("decoy-waiter");
    const locker = await connect("probe-real-locker");
    const blocked = await connect("probe-real-blocked");
    const observer = await connect("probe-real-observer");

    let decoyBlocked: Promise<pg.QueryResult> | undefined;
    let realBlocked: Promise<pg.QueryResult> | undefined;
    try {
      // Decoy: unrelated blocked session carrying the old unscoped literal name.
      await begin(holder.client);
      await holder.client.query(
        "select 1 from public.tickets where id = $1 for update",
        [decoyRowId],
      );
      await begin(decoy.client);
      await decoy.client.query(
        "select set_config('application_name', $1, false)",
        ["probe-real-blocked"],
      );
      decoyBlocked = hold(
        decoy.client.query(
          "select 1 from public.tickets where id = $1 for update",
          [decoyRowId],
        ),
      );
      await expect
        .poll(
          async () => {
            const result = await observer.client.query(
              `select 1 from pg_locks l join pg_stat_activity a on a.pid = l.pid
                where a.pid = $1 and not l.granted limit 1`,
              [decoy.pid],
            );
            return result.rowCount === 1;
          },
          {
            timeout: 10_000,
            interval: 10,
            message: "decoy never waited",
          },
        )
        .toBe(true);

      await begin(locker.client);
      await locker.client.query(
        "select 1 from public.tickets where id = $1 for update",
        [targetTicketId],
      );
      await begin(blocked.client);
      realBlocked = hold(
        blocked.client.query(
          "update public.tickets set updated_at = now() where id = $1",
          [targetTicketId],
        ),
      );

      await waitUntilWaiting(observer.client, blocked);

      const decoyState = await observer.client.query<{ granted: boolean }>(
        `select l.granted
           from pg_locks l
           join pg_stat_activity a on a.pid = l.pid
          where a.pid = $1 and not l.granted
          limit 1`,
        [decoy.pid],
      );
      expect(decoyState.rows[0]?.granted).toBe(false);

      await holder.client.query("rollback");
      await decoyBlocked.catch(() => undefined);
      await decoy.client.query("rollback").catch(() => undefined);

      await locker.client.query("commit");
      await realBlocked;
      await blocked.client.query("commit");
    } finally {
      await Promise.allSettled([
        holder.client.query("rollback"),
        locker.client.query("rollback"),
      ]);
      await settle(decoyBlocked, realBlocked);
      await Promise.allSettled([
        decoy.client.query("rollback"),
        blocked.client.query("rollback"),
      ]);
      await Promise.all(
        [holder, decoy, locker, blocked, observer].map((entry) =>
          entry.client.end(),
        ),
      );
    }
  });

  it("handles a probe failure while a target query is blocked without an unhandled rejection", async () => {
    const organizationId = await seedOrganization();
    const staffId = await seedProfile("Probe fail staff");
    const customerId = await seedProfile("Probe fail customer");
    const membershipId = await seedMembership(organizationId, staffId, "agent");
    await seedMembership(organizationId, customerId, "customer");
    const [firstTicketId, lateTicketId] = await seedTickets(
      organizationId,
      customerId,
      staffId,
      2,
    );
    expect(firstTicketId).toBeTruthy();

    const suspender = await connect("write-lock-probe-fail-a");
    const updater = await connect("write-lock-probe-fail-b");
    const observer = await connect("write-lock-probe-fail-observer");
    const unhandled: unknown[] = [];
    const onUnhandled = (reason: unknown) => {
      unhandled.push(reason);
    };
    process.on("unhandledRejection", onUnhandled);

    let suspend: Promise<unknown> | undefined;
    try {
      await begin(updater.client);
      await updater.client.query(
        "select 1 from public.tickets where id = $1 for update",
        [lateTicketId],
      );

      await begin(suspender.client);
      suspend = hold(
        suspender.client.query(
          "update public.memberships set status = 'suspended' where id = $1",
          [membershipId],
        ),
      );

      await expect(
        failAfterWaiting(observer.client, suspender),
      ).rejects.toThrow("probe failed");
    } finally {
      await updater.client.query("rollback").catch(() => undefined);
      await settle(suspend);
      await suspender.client.query("rollback").catch(() => undefined);
      await Promise.all([
        suspender.client.end(),
        updater.client.end(),
        observer.client.end(),
      ]);
    }

    try {
      await new Promise<void>((resolve) => setImmediate(resolve));
      expect(unhandled).toEqual([]);
    } finally {
      process.off("unhandledRejection", onUnhandled);
    }
  });
});

describe("account deletion ticket lock order", () => {
  it("deletes a user with more than 50 assigned tickets in each of two organisations while a late ticket in the second is updated", async () => {
    const firstOrganizationId = await seedOrganization();
    const secondOrganizationId = await seedOrganization();
    // delete_account walks memberships in organisation id order, so the
    // "second organisation" is the larger uuid.
    const [earlierOrganizationId, laterOrganizationId] = [
      firstOrganizationId,
      secondOrganizationId,
    ].sort();

    const callerId = await seedProfile("Deleting multi-org user");
    const ownerId = await seedProfile("Deleting multi-org owner");
    const customerId = await seedProfile("Deleting multi-org customer");
    for (const organizationId of [earlierOrganizationId, laterOrganizationId]) {
      await seedMembership(organizationId, ownerId, "owner");
      await seedMembership(organizationId, customerId, "customer");
      await seedMembership(organizationId, callerId, "agent");
    }

    const earlierTickets = await seedTickets(
      earlierOrganizationId,
      customerId,
      callerId,
      51,
    );
    const laterTickets = await seedTickets(
      laterOrganizationId,
      customerId,
      callerId,
      51,
    );
    const allTickets = [...earlierTickets, ...laterTickets];
    const lateTicketId = latestId(laterTickets);

    const deleter = await connect("write-lock-delete-multi-a", appDatabaseUrl);
    const updater = await connect("write-lock-delete-multi-b");
    const observer = await connect("write-lock-delete-multi-observer");

    let deletion: Promise<pg.QueryResult> | undefined;
    try {
      await begin(updater.client);
      await updater.client.query(
        "select 1 from public.tickets where id = $1 for update",
        [lateTicketId],
      );

      await beginAsUser(deleter.client, callerId);
      deletion = hold(
        deleter.client.query("select * from private.delete_account()"),
      );
      await waitUntilWaiting(observer.client, deleter);

      const update = releaseWhenDone(
        updater.client,
        updater.client.query(
          "update public.tickets set updated_at = now() where id = $1",
          [lateTicketId],
        ),
      );
      const [deletionResult, updateResult] = await Promise.allSettled([
        deletion,
        update,
      ]);
      expectNoLockFailure(deletionResult, "account deletion");
      expectNoLockFailure(updateResult, "late ticket update");
      await finish(deleter.client, deletionResult);

      expect(await countAssigned(allTickets)).toBe(0);
      const profile = await postgres.query<{ is_deleted: boolean }>(
        "select is_deleted from public.profiles where id = $1",
        [callerId],
      );
      expect(profile.rows[0].is_deleted).toBe(true);
    } finally {
      await updater.client.query("rollback").catch(() => undefined);
      await settle(deletion);
      await deleter.client.query("rollback").catch(() => undefined);
      await Promise.all([
        deleter.client.end(),
        updater.client.end(),
        observer.client.end(),
      ]);
    }
  });

  it("deletes two users who share two organisations concurrently without a deadlock", async () => {
    const firstOrganizationId = await seedOrganization();
    const secondOrganizationId = await seedOrganization();
    const organizationIds = [firstOrganizationId, secondOrganizationId].sort();

    const firstUserId = await seedProfile("Concurrent delete one");
    const secondUserId = await seedProfile("Concurrent delete two");
    const ownerId = await seedProfile("Concurrent delete owner");
    const customerId = await seedProfile("Concurrent delete customer");

    const firstUserTickets: string[] = [];
    const secondUserTickets: string[] = [];
    for (const organizationId of organizationIds) {
      await seedMembership(organizationId, ownerId, "owner");
      await seedMembership(organizationId, customerId, "customer");
      await seedMembership(organizationId, firstUserId, "agent");
      await seedMembership(organizationId, secondUserId, "agent");
      firstUserTickets.push(
        ...(await seedTickets(organizationId, customerId, firstUserId, 51)),
      );
      secondUserTickets.push(
        ...(await seedTickets(organizationId, customerId, secondUserId, 51)),
      );
    }

    const first = await connect("write-lock-delete-pair-a", appDatabaseUrl);
    const second = await connect("write-lock-delete-pair-b", appDatabaseUrl);

    try {
      await beginAsUser(first.client, firstUserId);
      await beginAsUser(second.client, secondUserId);

      const [firstResult, secondResult] = await Promise.allSettled([
        releaseWhenDone(
          first.client,
          first.client.query("select * from private.delete_account()"),
        ),
        releaseWhenDone(
          second.client,
          second.client.query("select * from private.delete_account()"),
        ),
      ]);
      expectNoLockFailure(firstResult, "first account deletion");
      expectNoLockFailure(secondResult, "second account deletion");

      expect(await countAssigned(firstUserTickets)).toBe(0);
      expect(await countAssigned(secondUserTickets)).toBe(0);
      const profiles = await postgres.query<{ is_deleted: boolean }>(
        "select is_deleted from public.profiles where id = any($1::uuid[])",
        [[firstUserId, secondUserId]],
      );
      expect(profiles.rows).toHaveLength(2);
      expect(profiles.rows.every((row) => row.is_deleted)).toBe(true);
    } finally {
      await Promise.all([first.client.end(), second.client.end()]);
    }
  });
});
