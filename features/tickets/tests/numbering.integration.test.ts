import { sql } from "drizzle-orm";
import pg from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  configureTestPool,
  getPool,
  resetTestPoolConfig,
} from "../../../lib/db/client";
import { withUserTransaction } from "../../../lib/db/with-user-transaction";
import { createIntegrationRun } from "../../../tests/support/integration-run";
import {
  claimsFor,
  waitForApplicationLock,
} from "../../../tests/support/attachments";

const databaseUrl = process.env.DATABASE_URL;
const directDatabaseUrl = process.env.DIRECT_DATABASE_URL;

if (!databaseUrl || !directDatabaseUrl) {
  throw new Error(
    "integration tests need DATABASE_URL and DIRECT_DATABASE_URL; run `pnpm db:start && pnpm db:reset && pnpm db:env`",
  );
}

const run = createIntegrationRun("numbering");
const APP_NAME = `numbering-${run.id}`;
const INSERT_TICKET = `
  insert into public.tickets (organization_id, customer_user_id, subject, status)
  values ($1, $2, $3, 'open')
  returning number
`;

let postgres: pg.Client;
let slugCounter = 0;

type SeededOrganization = {
  organizationId: string;
  customerId: string;
};

async function seedOrganization(): Promise<SeededOrganization> {
  slugCounter += 1;
  const organizationId = run.uuid();
  const customerId = run.uuid();
  const slug = run.slug(`numbering-${slugCounter}`);

  run.trackOrganization(organizationId);
  run.trackProfile(customerId);
  run.track("organization_slugs", slug);

  await postgres.query(
    "insert into public.profiles (id, display_name) values ($1, $2)",
    [customerId, `Numbering customer ${slugCounter}`],
  );
  await postgres.query(
    "insert into public.organizations (id, name, slug) values ($1, $2, $3)",
    [organizationId, `Numbering ${slugCounter}`, slug],
  );
  await postgres.query(
    "insert into public.organization_slugs (slug, organization_id) values ($1, $2)",
    [slug, organizationId],
  );
  await postgres.query(
    "insert into public.memberships (organization_id, user_id, role, status) values ($1, $2, 'customer', 'active')",
    [organizationId, customerId],
  );

  return { organizationId, customerId };
}

async function setCounter(
  organizationId: string,
  value: number,
): Promise<void> {
  await postgres.query(
    "update public.organizations set next_ticket_number = $2 where id = $1",
    [organizationId, value],
  );
}

async function readCounter(organizationId: string): Promise<number> {
  const result = await postgres.query<{ next_ticket_number: number }>(
    "select next_ticket_number from public.organizations where id = $1",
    [organizationId],
  );
  return result.rows[0].next_ticket_number;
}

async function insertWithoutNumber(
  organizationId: string,
  customerId: string,
  subject: string,
): Promise<number> {
  return withUserTransaction(claimsFor(customerId), async (tx) => {
    const rows = await tx.execute<{ number: number }>(
      sql`insert into public.tickets
            (organization_id, customer_user_id, subject, status)
          values (${organizationId}, ${customerId}, ${subject}, 'open')
          returning number`,
      "objects",
    );
    const row = rows[0];
    if (!row) {
      throw new Error("ticket insert returned no row");
    }
    return row.number;
  });
}

async function startCustomerTransaction(
  client: pg.Client,
  customerId: string,
): Promise<void> {
  await client.query("begin");
  await client.query("set local role tcktr_app");
  await client.query("select set_config('request.jwt.claim.sub', $1, true)", [
    customerId,
  ]);
  await client.query("select set_config('request.jwt.claims', $1, true)", [
    JSON.stringify({ sub: customerId, role: "authenticated" }),
  ]);
}

beforeAll(async () => {
  configureTestPool({ max: 1, applicationName: APP_NAME });
  postgres = new pg.Client({ connectionString: directDatabaseUrl });
  await postgres.connect();
});

afterAll(async () => {
  try {
    await run.cleanup({ db: postgres });
  } finally {
    await postgres?.end();
    try {
      await getPool().end();
    } finally {
      resetTestPoolConfig();
    }
  }
});

describe("ticket number allocation", () => {
  it("allocates the next number when the insert omits it and advances the counter", async () => {
    const { organizationId, customerId } = await seedOrganization();
    await setCounter(organizationId, 40);

    const first = await insertWithoutNumber(
      organizationId,
      customerId,
      "First request",
    );
    const second = await insertWithoutNumber(
      organizationId,
      customerId,
      "Second request",
    );

    expect(first).toBe(40);
    expect(second).toBe(41);
    expect(await readCounter(organizationId)).toBe(42);
  });

  it("rejects a duplicate explicit (organisation, number) insert with 23505", async () => {
    const { organizationId, customerId } = await seedOrganization();
    await setCounter(organizationId, 7);

    const allocated = await insertWithoutNumber(
      organizationId,
      customerId,
      "Allocated request",
    );

    await expect(
      postgres.query(
        `insert into public.tickets
           (organization_id, number, customer_user_id, subject, status)
         values ($1, $2, $3, 'Duplicate number', 'open')`,
        [organizationId, allocated, customerId],
      ),
    ).rejects.toMatchObject({
      code: "23505",
      constraint: "tickets_organization_id_number_key",
    });
  });

  it("allocates consecutive numbers for two overlapping connections and advances by two", async () => {
    const { organizationId, customerId } = await seedOrganization();
    await setCounter(organizationId, 100);

    const firstName = `${APP_NAME}-race-first`;
    const secondName = `${APP_NAME}-race-second`;
    const first = new pg.Client({
      connectionString: databaseUrl,
      application_name: firstName,
    });
    const second = new pg.Client({
      connectionString: databaseUrl,
      application_name: secondName,
    });
    await first.connect();
    await second.connect();

    try {
      await startCustomerTransaction(first, customerId);
      await startCustomerTransaction(second, customerId);

      const start = await readCounter(organizationId);

      const firstInsert = await first.query(INSERT_TICKET, [
        organizationId,
        customerId,
        "Race first",
      ]);
      let settled = false;
      const secondInsert = second
        .query(INSERT_TICKET, [organizationId, customerId, "Race second"])
        .then(
          (value) => {
            settled = true;
            return value;
          },
          (error: unknown) => {
            settled = true;
            throw error;
          },
        );

      await waitForApplicationLock(postgres, secondName, () => settled);
      expect(settled).toBe(false);

      await first.query("commit");
      const secondResult = await secondInsert;
      await second.query("commit");

      expect([firstInsert.rows[0].number, secondResult.rows[0].number]).toEqual(
        [start, start + 1],
      );
      expect(await readCounter(organizationId)).toBe(start + 2);
    } finally {
      await first.end();
      await second.end();
    }
  });

  it("waits for a held organisation row lock before assigning the next number", async () => {
    const { organizationId, customerId } = await seedOrganization();
    await setCounter(organizationId, 21);

    const lock = new pg.Client({ connectionString: directDatabaseUrl });
    await lock.connect();

    try {
      await lock.query("begin");
      await lock.query(
        "select 1 from public.organizations where id = $1 for update",
        [organizationId],
      );

      let settled = false;
      const insertion = insertWithoutNumber(
        organizationId,
        customerId,
        "Locked request",
      ).then(
        (value) => {
          settled = true;
          return { status: "resolved" as const, value };
        },
        (error: unknown) => {
          settled = true;
          return { status: "rejected" as const, error };
        },
      );

      await waitForApplicationLock(postgres, APP_NAME, () => settled);
      expect(settled).toBe(false);

      await lock.query("rollback");

      const result = await insertion;
      expect(result.status).toBe("resolved");
      if (result.status === "resolved") {
        expect(result.value).toBe(21);
      }
      expect(await readCounter(organizationId)).toBe(22);
    } finally {
      await lock.end();
    }
  });
});
