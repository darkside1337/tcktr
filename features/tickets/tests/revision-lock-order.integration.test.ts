import pg from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createIntegrationRun } from "@/tests/support/integration-run";

// Lock-order coverage for the organisation ticket revision counter
// (private.ticket_revisions). Two real Postgres transactions overlap on the
// same counter row; a deterministic pg_locks probe (never a sleep) decides
// when the second writer is actually waiting, so the overlap is proven rather
// than assumed. Every transaction sets lock_timeout, so a lock-order bug
// surfaces as 55P03 or 40P01 instead of a hung test.

const directDatabaseUrl = process.env.DIRECT_DATABASE_URL;

if (!directDatabaseUrl) {
  throw new Error(
    "integration tests need DIRECT_DATABASE_URL; run `pnpm db:start && pnpm db:env`",
  );
}

const run = createIntegrationRun("revision-lock-order");
let postgres: pg.Client;
let slugCounter = 0;

type Seeded = {
  organizationId: string;
  customerId: string;
  staffId: string;
};

async function seedOrganization(): Promise<Seeded> {
  slugCounter += 1;
  const organizationId = run.uuid();
  const customerId = run.uuid();
  const staffId = run.uuid();
  const slug = run.slug(`revision-${slugCounter}`);

  run.trackOrganization(organizationId);
  run.trackProfile(customerId);
  run.trackProfile(staffId);
  run.track("organization_slugs", slug);

  await postgres.query(
    "insert into public.profiles (id, display_name) values ($1, $2), ($3, $4)",
    [
      customerId,
      `Revision customer ${slugCounter}`,
      staffId,
      `Revision staff ${slugCounter}`,
    ],
  );
  await postgres.query(
    "insert into public.organizations (id, name, slug) values ($1, $2, $3)",
    [organizationId, `Revision ${slugCounter}`, slug],
  );
  await postgres.query(
    "insert into public.organization_slugs (slug, organization_id) values ($1, $2)",
    [slug, organizationId],
  );
  await postgres.query(
    `insert into public.memberships (organization_id, user_id, role, status)
     values ($1, $2, 'customer', 'active'), ($1, $3, 'agent', 'active')`,
    [organizationId, customerId, staffId],
  );

  return { organizationId, customerId, staffId };
}

async function seedTicket(
  seeded: Seeded,
  subject: string,
  assigneeId: string | null = null,
): Promise<string> {
  const result = await postgres.query<{ id: string }>(
    `insert into public.tickets
       (organization_id, customer_user_id, assignee_user_id, subject, status)
     values ($1, $2, $3, $4, 'open')
     returning id`,
    [seeded.organizationId, seeded.customerId, assigneeId, subject],
  );
  return result.rows[0].id;
}

async function readRevision(organizationId: string): Promise<number> {
  const result = await postgres.query<{ revision: string }>(
    `select coalesce(
       (select revision::text from private.ticket_revisions where organization_id = $1),
       '0'
     ) as revision`,
    [organizationId],
  );
  return Number(result.rows[0].revision);
}

async function readNextNumber(organizationId: string): Promise<number> {
  const result = await postgres.query<{ next_ticket_number: number }>(
    "select next_ticket_number from public.organizations where id = $1",
    [organizationId],
  );
  return result.rows[0].next_ticket_number;
}

type ProbeClient = { client: pg.Client; pid: number; name: string };

async function connect(name: string): Promise<ProbeClient> {
  const scopedName = `${name}-${run.id}`;
  const client = new pg.Client({ connectionString: directDatabaseUrl });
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

// Deterministic synchronisation: poll the server's lock table until the target
// backend (identified by PID and run-scoped application name) has an ungranted
// lock. The transaction is already blocked by then, so the probe observes an
// ordering the row locks enforce; it never creates one.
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

describe("ticket revision counter lock order", () => {
  it("serialises two ticket updates in one organisation without a deadlock", async () => {
    const seeded = await seedOrganization();
    const first = await seedTicket(seeded, "First");
    const second = await seedTicket(seeded, "Second");
    const start = await readRevision(seeded.organizationId);

    const a = await connect("revision-update-a");
    const b = await connect("revision-update-b");
    const observer = await connect("revision-update-observer");

    let secondUpdate: Promise<pg.QueryResult> | undefined;
    try {
      await begin(a.client);
      await a.client.query(
        "update public.tickets set updated_at = now() where id = $1",
        [first],
      );

      await begin(b.client);
      secondUpdate = hold(
        b.client.query(
          "update public.tickets set updated_at = now() where id = $1",
          [second],
        ),
      );
      await waitUntilWaiting(observer.client, b);

      await a.client.query("commit");
      await secondUpdate;
      await b.client.query("commit");

      expect(await readRevision(seeded.organizationId)).toBe(start + 2);
    } finally {
      await a.client.query("rollback").catch(() => undefined);
      await settle(secondUpdate);
      await b.client.query("rollback").catch(() => undefined);
      await Promise.all([
        a.client.end(),
        b.client.end(),
        observer.client.end(),
      ]);
    }
  });

  it("overlaps a ticket insert (organisation then counter) with a ticket update (ticket then counter) without a deadlock", async () => {
    const seeded = await seedOrganization();
    const existing = await seedTicket(seeded, "Existing");
    const start = await readRevision(seeded.organizationId);
    const startNumber = await readNextNumber(seeded.organizationId);

    const a = await connect("revision-insert-a");
    const b = await connect("revision-insert-b");
    const observer = await connect("revision-insert-observer");

    let update: Promise<pg.QueryResult> | undefined;
    try {
      await begin(a.client);
      await a.client.query(
        `insert into public.tickets
           (organization_id, customer_user_id, subject, status)
         values ($1, $2, 'Inserted', 'open')`,
        [seeded.organizationId, seeded.customerId],
      );

      await begin(b.client);
      update = hold(
        b.client.query(
          "update public.tickets set updated_at = now() where id = $1",
          [existing],
        ),
      );
      await waitUntilWaiting(observer.client, b);

      await a.client.query("commit");
      await update;
      await b.client.query("commit");

      expect(await readRevision(seeded.organizationId)).toBe(start + 2);
      expect(await readNextNumber(seeded.organizationId)).toBe(startNumber + 1);
    } finally {
      await a.client.query("rollback").catch(() => undefined);
      await settle(update);
      await b.client.query("rollback").catch(() => undefined);
      await Promise.all([
        a.client.end(),
        b.client.end(),
        observer.client.end(),
      ]);
    }
  });

  it("serialises two inserts through the organisation row and bumps the revision twice", async () => {
    const seeded = await seedOrganization();
    const start = await readRevision(seeded.organizationId);
    const startNumber = await readNextNumber(seeded.organizationId);

    const a = await connect("revision-number-a");
    const b = await connect("revision-number-b");
    const observer = await connect("revision-number-observer");

    let secondInsert: Promise<pg.QueryResult<{ number: number }>> | undefined;
    try {
      await begin(a.client);
      const firstInsert = await a.client.query<{ number: number }>(
        `insert into public.tickets
           (organization_id, customer_user_id, subject, status)
         values ($1, $2, 'First insert', 'open')
         returning number`,
        [seeded.organizationId, seeded.customerId],
      );

      await begin(b.client);
      secondInsert = hold(
        b.client.query<{ number: number }>(
          `insert into public.tickets
             (organization_id, customer_user_id, subject, status)
           values ($1, $2, 'Second insert', 'open')
           returning number`,
          [seeded.organizationId, seeded.customerId],
        ),
      );
      await waitUntilWaiting(observer.client, b);

      await a.client.query("commit");
      const second = await secondInsert;
      await b.client.query("commit");

      expect([firstInsert.rows[0].number, second.rows[0].number]).toEqual([
        startNumber,
        startNumber + 1,
      ]);
      expect(await readRevision(seeded.organizationId)).toBe(start + 2);
    } finally {
      await a.client.query("rollback").catch(() => undefined);
      await settle(secondInsert);
      await b.client.query("rollback").catch(() => undefined);
      await Promise.all([
        a.client.end(),
        b.client.end(),
        observer.client.end(),
      ]);
    }
  });

  it("suspends a member with two assigned tickets while one ticket is updated without a deadlock", async () => {
    const seeded = await seedOrganization();
    const first = await seedTicket(seeded, "Assigned one", seeded.staffId);
    const second = await seedTicket(seeded, "Assigned two", seeded.staffId);
    const start = await readRevision(seeded.organizationId);

    const membership = await postgres.query<{ id: string }>(
      "select id from public.memberships where organization_id = $1 and user_id = $2",
      [seeded.organizationId, seeded.staffId],
    );

    const a = await connect("revision-suspend-a");
    const b = await connect("revision-suspend-b");
    const observer = await connect("revision-suspend-observer");

    let suspend: Promise<pg.QueryResult> | undefined;
    try {
      // Hold the second ticket first: the membership trigger locks its ticket
      // set in id order before it bumps the counter, so it waits here instead
      // of holding the counter while it waits.
      await begin(b.client);
      await b.client.query(
        "select 1 from public.tickets where id = $1 for update",
        [second],
      );

      await begin(a.client);
      suspend = hold(
        a.client.query(
          "update public.memberships set status = 'suspended' where id = $1",
          [membership.rows[0].id],
        ),
      );
      await waitUntilWaiting(observer.client, a);

      await b.client.query(
        "update public.tickets set updated_at = now() where id = $1",
        [second],
      );
      await b.client.query("commit");

      await suspend;
      await a.client.query("commit");

      const assigned = await postgres.query(
        "select count(*)::int as count from public.tickets where id in ($1, $2) and assignee_user_id is not null",
        [first, second],
      );
      expect(assigned.rows[0].count).toBe(0);
      expect(await readRevision(seeded.organizationId)).toBe(start + 3);
    } finally {
      await b.client.query("rollback").catch(() => undefined);
      await settle(suspend);
      await a.client.query("rollback").catch(() => undefined);
      await Promise.all([
        a.client.end(),
        b.client.end(),
        observer.client.end(),
      ]);
    }
  });

  it("ignores a decoy blocked session with the old unscoped name and waits for the actual target pid", async () => {
    const seeded = await seedOrganization();
    const target = await seedTicket(seeded, "Probe target");
    const unrelated = await seedTicket(seeded, "Unrelated row");

    const a = await connect("probe-real-a");
    const b = await connect("probe-real-b");
    const observer = await connect("probe-real-observer");
    const decoyHolder = await connect("decoy-holder");
    const decoyWaiter = await connect("decoy-waiter");

    let decoyBlocked: Promise<pg.QueryResult> | undefined;
    let realBlocked: Promise<pg.QueryResult> | undefined;
    try {
      // Decoy: an unrelated blocked session carrying the old unscoped literal
      // name. The probe must ignore it.
      await begin(decoyHolder.client);
      await decoyHolder.client.query(
        "select 1 from public.tickets where id = $1 for update",
        [unrelated],
      );
      await begin(decoyWaiter.client);
      await decoyWaiter.client.query(
        "select set_config('application_name', $1, false)",
        ["probe-real-b"],
      );
      decoyBlocked = hold(
        decoyWaiter.client.query(
          "select 1 from public.tickets where id = $1 for update",
          [unrelated],
        ),
      );
      await expect
        .poll(
          async () => {
            const result = await observer.client.query(
              `select 1 from pg_locks l join pg_stat_activity a on a.pid = l.pid
                where a.pid = $1 and not l.granted limit 1`,
              [decoyWaiter.pid],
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

      // Real target blocks on the ticket row under test.
      await begin(a.client);
      await a.client.query(
        "update public.tickets set updated_at = now() where id = $1",
        [target],
      );
      await begin(b.client);
      realBlocked = hold(
        b.client.query(
          "update public.tickets set updated_at = now() where id = $1",
          [target],
        ),
      );

      await waitUntilWaiting(observer.client, b);

      const decoyState = await observer.client.query<{ granted: boolean }>(
        `select l.granted
           from pg_locks l
           join pg_stat_activity a on a.pid = l.pid
          where a.pid = $1 and not l.granted
          limit 1`,
        [decoyWaiter.pid],
      );
      expect(decoyState.rows[0]?.granted).toBe(false);

      await decoyHolder.client.query("rollback");
      await decoyBlocked.catch(() => undefined);
      await decoyWaiter.client.query("rollback").catch(() => undefined);

      await a.client.query("commit");
      await realBlocked;
      await b.client.query("commit");
    } finally {
      await Promise.allSettled([
        decoyHolder.client.query("rollback"),
        a.client.query("rollback"),
      ]);
      await settle(decoyBlocked, realBlocked);
      await Promise.allSettled([
        decoyWaiter.client.query("rollback"),
        b.client.query("rollback"),
      ]);
      await Promise.all(
        [a, b, observer, decoyHolder, decoyWaiter].map((entry) =>
          entry.client.end(),
        ),
      );
    }
  });

  it("handles a probe failure while a target query is blocked without an unhandled rejection", async () => {
    const seeded = await seedOrganization();
    const first = await seedTicket(seeded, "First");
    const second = await seedTicket(seeded, "Second");

    const a = await connect("revision-probe-fail-a");
    const b = await connect("revision-probe-fail-b");
    const observer = await connect("revision-probe-fail-observer");
    const unhandled: unknown[] = [];
    const onUnhandled = (reason: unknown) => {
      unhandled.push(reason);
    };
    process.on("unhandledRejection", onUnhandled);

    let blocked: Promise<pg.QueryResult> | undefined;
    try {
      await begin(a.client);
      await a.client.query(
        "update public.tickets set updated_at = now() where id = $1",
        [first],
      );

      await begin(b.client);
      blocked = hold(
        b.client.query(
          "update public.tickets set updated_at = now() where id = $1",
          [second],
        ),
      );

      await expect(failAfterWaiting(observer.client, b)).rejects.toThrow(
        "probe failed",
      );
    } finally {
      await a.client.query("rollback").catch(() => undefined);
      await settle(blocked);
      await b.client.query("rollback").catch(() => undefined);
      await Promise.all([
        a.client.end(),
        b.client.end(),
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
