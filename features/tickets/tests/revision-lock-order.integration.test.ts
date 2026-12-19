import pg from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createIntegrationRun } from "../../../tests/support/integration-run";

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

async function connect(name: string): Promise<pg.Client> {
  const client = new pg.Client({ connectionString: directDatabaseUrl });
  await client.connect();
  await client.query("select set_config('application_name', $1, false)", [
    name,
  ]);
  return client;
}

async function begin(client: pg.Client): Promise<void> {
  await client.query("begin");
  await client.query("set local lock_timeout = '5s'");
}

// Deterministic synchronisation: poll the server's lock table until `name` has
// an ungranted lock. The transaction is already blocked by then, so the probe
// observes an ordering the row locks enforce; it never creates one.
async function waitUntilWaiting(
  observer: pg.Client,
  name: string,
): Promise<void> {
  for (let attempt = 0; attempt < 1000; attempt += 1) {
    const result = await observer.query(
      `select 1
         from pg_locks l
         join pg_stat_activity a on a.pid = l.pid
        where a.application_name = $1
          and not l.granted
        limit 1`,
      [name],
    );
    if (result.rowCount === 1) return;
    await new Promise((resolve) => setTimeout(resolve, 10));
  }
  throw new Error(`${name} never waited on a lock`);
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

    try {
      await begin(a);
      await a.query(
        "update public.tickets set updated_at = now() where id = $1",
        [first],
      );

      await begin(b);
      const secondUpdate = b.query(
        "update public.tickets set updated_at = now() where id = $1",
        [second],
      );
      await waitUntilWaiting(observer, "revision-update-b");

      await a.query("commit");
      await secondUpdate;
      await b.query("commit");

      expect(await readRevision(seeded.organizationId)).toBe(start + 2);
    } finally {
      await Promise.all([a.end(), b.end(), observer.end()]);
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

    try {
      await begin(a);
      await a.query(
        `insert into public.tickets
           (organization_id, customer_user_id, subject, status)
         values ($1, $2, 'Inserted', 'open')`,
        [seeded.organizationId, seeded.customerId],
      );

      await begin(b);
      const update = b.query(
        "update public.tickets set updated_at = now() where id = $1",
        [existing],
      );
      await waitUntilWaiting(observer, "revision-insert-b");

      await a.query("commit");
      await update;
      await b.query("commit");

      expect(await readRevision(seeded.organizationId)).toBe(start + 2);
      expect(await readNextNumber(seeded.organizationId)).toBe(startNumber + 1);
    } finally {
      await Promise.all([a.end(), b.end(), observer.end()]);
    }
  });

  it("serialises two inserts through the organisation row and bumps the revision twice", async () => {
    const seeded = await seedOrganization();
    const start = await readRevision(seeded.organizationId);
    const startNumber = await readNextNumber(seeded.organizationId);

    const a = await connect("revision-number-a");
    const b = await connect("revision-number-b");
    const observer = await connect("revision-number-observer");

    try {
      await begin(a);
      const firstInsert = a.query(
        `insert into public.tickets
           (organization_id, customer_user_id, subject, status)
         values ($1, $2, 'First insert', 'open')
         returning number`,
        [seeded.organizationId, seeded.customerId],
      );

      await begin(b);
      const secondInsert = b.query(
        `insert into public.tickets
           (organization_id, customer_user_id, subject, status)
         values ($1, $2, 'Second insert', 'open')
         returning number`,
        [seeded.organizationId, seeded.customerId],
      );
      await waitUntilWaiting(observer, "revision-number-b");

      await a.query("commit");
      const first = await firstInsert;
      const second = await secondInsert;
      await b.query("commit");

      expect([first.rows[0].number, second.rows[0].number]).toEqual([
        startNumber,
        startNumber + 1,
      ]);
      expect(await readRevision(seeded.organizationId)).toBe(start + 2);
    } finally {
      await Promise.all([a.end(), b.end(), observer.end()]);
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

    try {
      // Hold the second ticket first: the membership trigger locks its ticket
      // set in id order before it bumps the counter, so it waits here instead
      // of holding the counter while it waits.
      await begin(b);
      await b.query("select 1 from public.tickets where id = $1 for update", [
        second,
      ]);

      await begin(a);
      const suspend = a.query(
        "update public.memberships set status = 'suspended' where id = $1",
        [membership.rows[0].id],
      );
      await waitUntilWaiting(observer, "revision-suspend-a");

      await b.query(
        "update public.tickets set updated_at = now() where id = $1",
        [second],
      );
      await b.query("commit");

      await suspend;
      await a.query("commit");

      const assigned = await postgres.query(
        "select count(*)::int as count from public.tickets where id in ($1, $2) and assignee_user_id is not null",
        [first, second],
      );
      expect(assigned.rows[0].count).toBe(0);
      expect(await readRevision(seeded.organizationId)).toBe(start + 3);
    } finally {
      await Promise.all([a.end(), b.end(), observer.end()]);
    }
  });
});
