import pg from "pg";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { createIntegrationRun } from "@/tests/support/integration-run";

const directDatabaseUrl = process.env.DIRECT_DATABASE_URL;
const appDatabaseUrl = process.env.DATABASE_URL;

if (!directDatabaseUrl || !appDatabaseUrl) {
  throw new Error(
    "integration tests need DATABASE_URL and DIRECT_DATABASE_URL; run `pnpm db:start && pnpm db:reset && pnpm db:env`",
  );
}

const run = createIntegrationRun("ticket-membership-race");
let postgres: pg.Client;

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
  const id = run.uuid();
  const slug = run.slug("membership-race");
  run.trackOrganization(id);
  run.track("organization_slugs", slug);
  await postgres.query(
    "insert into public.organizations (id, name, slug, next_ticket_number) values ($1, $2, $3, 2)",
    [id, `Membership race ${slug}`, slug],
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
  role: "admin" | "agent" | "customer",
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

async function seedTicket(
  organizationId: string,
  customerId: string,
): Promise<string> {
  const id = run.uuid();
  run.track("tickets", id);
  await postgres.query(
    `insert into public.tickets
       (id, organization_id, number, customer_user_id, subject, status)
     values ($1, $2, 1, $3, 'Membership race ticket', 'open')`,
    [id, organizationId, customerId],
  );
  return id;
}

type ProbeClient = { client: pg.Client; pid: number; name: string };

async function connect(
  name: string,
  connectionString = directDatabaseUrl,
): Promise<ProbeClient> {
  const scopedName = `${name}-${run.id}`;
  const client = new pg.Client({ connectionString });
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

async function beginAsAdmin(client: pg.Client, userId: string): Promise<void> {
  await begin(client);
  await client.query(
    `select set_config('role', 'tcktr_app', true),
            set_config('request.jwt.claims', $1, true),
            set_config('request.jwt.claim.sub', $2, true)`,
    [JSON.stringify({ sub: userId, role: "authenticated" }), userId],
  );
}

// Reports whether the target backend reached a lock wait before its statement
// settled. Under the fixed trigger the statement waits on the membership row;
// before the fix it completes against the stale committed row.
async function waitForSettledOrLock(
  observer: pg.Client,
  target: ProbeClient,
  isSettled: () => boolean,
): Promise<"settled" | "waiting"> {
  return vi.waitFor(
    async () => {
      if (isSettled()) return "settled";
      const waiting = await observer.query(
        `select 1
           from pg_locks l
           join pg_stat_activity a on a.pid = l.pid
          where a.pid = $1
            and a.application_name = $2
            and not l.granted
          limit 1`,
        [target.pid, target.name],
      );
      if (waiting.rowCount === 1) return "waiting";
      throw new Error(`${target.name} neither settled nor waited on a lock`);
    },
    {
      timeout: 10_000,
      interval: 10,
      message: `${target.name} neither settled nor waited on a lock`,
    },
  );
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

describe("ticket assignment membership race", () => {
  it("waits for a concurrent suspension and rejects the assignment with 23514", async () => {
    const organizationId = await seedOrganization();
    const adminId = await seedProfile("Race Admin");
    const agentId = await seedProfile("Race Agent");
    const customerId = await seedProfile("Race Customer");
    await seedMembership(organizationId, adminId, "admin");
    const agentMembershipId = await seedMembership(
      organizationId,
      agentId,
      "agent",
    );
    await seedMembership(organizationId, customerId, "customer");
    const ticketId = await seedTicket(organizationId, customerId);

    const suspender = await connect("membership-race-suspend");
    const assigner = await connect("membership-race-assign", appDatabaseUrl);

    try {
      await begin(suspender.client);
      await suspender.client.query(
        "update public.memberships set status = 'suspended' where id = $1",
        [agentMembershipId],
      );

      await beginAsAdmin(assigner.client, adminId);
      let settled = false;
      let assignError: unknown;
      const assignPromise = assigner.client
        .query(
          `update public.tickets
              set assignee_user_id = $1, version = version + 1
            where id = $2`,
          [agentId, ticketId],
        )
        .then(
          () => {
            settled = true;
          },
          (error: unknown) => {
            settled = true;
            assignError = error;
          },
        );

      await waitForSettledOrLock(postgres, assigner, () => settled);
      await suspender.client.query("commit");
      await assignPromise;
      if (assignError === undefined) {
        await assigner.client.query("commit");
      } else {
        await assigner.client.query("rollback").catch(() => undefined);
      }

      expect(assignError).toBeDefined();
      expect((assignError as { code?: string }).code).toBe("23514");
      expect((assignError as { message?: string }).message).toContain(
        "ticket assignee must be an active staff member",
      );
    } finally {
      await assigner.client.query("rollback").catch(() => undefined);
      await suspender.client.query("rollback").catch(() => undefined);
      await Promise.all([assigner.client.end(), suspender.client.end()]);
    }

    const finalTicket = await postgres.query<{
      assignee_user_id: string | null;
      version: number;
    }>("select assignee_user_id, version from public.tickets where id = $1", [
      ticketId,
    ]);
    expect(finalTicket.rows[0]).toEqual({
      assignee_user_id: null,
      version: 1,
    });
    const membership = await postgres.query<{ status: string }>(
      "select status from public.memberships where id = $1",
      [agentMembershipId],
    );
    expect(membership.rows[0].status).toBe("suspended");
  });

  it("keeps the assignment's share lock so a concurrent suspension unassigns the ticket", async () => {
    const organizationId = await seedOrganization();
    const adminId = await seedProfile("Share Admin");
    const agentId = await seedProfile("Share Agent");
    const customerId = await seedProfile("Share Customer");
    await seedMembership(organizationId, adminId, "admin");
    const agentMembershipId = await seedMembership(
      organizationId,
      agentId,
      "agent",
    );
    await seedMembership(organizationId, customerId, "customer");
    const ticketId = await seedTicket(organizationId, customerId);

    const assigner = await connect("membership-share-assign", appDatabaseUrl);
    const suspender = await connect("membership-share-suspend");

    try {
      await beginAsAdmin(assigner.client, adminId);
      await assigner.client.query(
        `update public.tickets
            set assignee_user_id = $1, version = version + 1
          where id = $2`,
        [agentId, ticketId],
      );

      await begin(suspender.client);
      let settled = false;
      let suspendError: unknown;
      const suspendPromise = suspender.client
        .query(
          "update public.memberships set status = 'suspended' where id = $1",
          [agentMembershipId],
        )
        .then(
          () => {
            settled = true;
          },
          (error: unknown) => {
            settled = true;
            suspendError = error;
          },
        );

      const state = await waitForSettledOrLock(
        postgres,
        suspender,
        () => settled,
      );
      if (state === "waiting") {
        await assigner.client.query("commit");
        await suspendPromise;
        await suspender.client.query("commit");
      } else {
        await suspender.client.query("commit");
        await assigner.client.query("commit");
        await suspendPromise;
      }

      expect(suspendError).toBeUndefined();
    } finally {
      await assigner.client.query("rollback").catch(() => undefined);
      await suspender.client.query("rollback").catch(() => undefined);
      await Promise.all([assigner.client.end(), suspender.client.end()]);
    }

    const finalTicket = await postgres.query<{
      assignee_user_id: string | null;
      status: string;
    }>("select assignee_user_id, status from public.tickets where id = $1", [
      ticketId,
    ]);
    expect(finalTicket.rows[0]).toEqual({
      assignee_user_id: null,
      status: "open",
    });
    const unassignedAudit = await postgres.query<{ total: string }>(
      `select count(*)::text as total
         from public.audit_events
        where ticket_id = $1 and event_type = 'ticket.unassigned'`,
      [ticketId],
    );
    expect(Number(unassignedAudit.rows[0].total)).toBe(1);
    const membership = await postgres.query<{ status: string }>(
      "select status from public.memberships where id = $1",
      [agentMembershipId],
    );
    expect(membership.rows[0].status).toBe("suspended");
  });
});
