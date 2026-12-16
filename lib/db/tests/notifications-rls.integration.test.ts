import { sql } from "drizzle-orm";
import pg from "pg";
import {
  afterAll,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";
import {
  createIntegrationRun,
  type AuthenticatedTestUser,
  type TestAuthUser,
} from "../../../tests/support/integration-run";
import { setClaims } from "../../../tests/support/attachments";
import { getPool } from "../client";
import {
  withUserTransaction,
  type VerifiedClaims,
} from "../with-user-transaction";

const mocks = vi.hoisted(() => ({ getVerifiedClaims: vi.fn() }));
vi.mock("../../auth/server", () => ({
  getVerifiedClaims: mocks.getVerifiedClaims,
}));

import {
  getUnreadCount,
  listNotifications,
} from "../../../features/notifications/queries";
import {
  markAllNotificationsRead,
  markNotificationRead,
} from "../../../features/notifications/mutations";

// S-09 RLS policy seam: the authenticated read path (P-20 + the SELECT policy)
// against a raw JWT, and P-20's verdicts against the tcktr_app policy on the
// same fixtures. No notification is ever inserted as an API role: the table
// has no INSERT grant.

const directDatabaseUrl = process.env.DIRECT_DATABASE_URL;

if (!directDatabaseUrl) {
  throw new Error(
    "integration tests need DIRECT_DATABASE_URL; run `pnpm db:start && pnpm db:reset && pnpm db:env`",
  );
}

const run = createIntegrationRun("notifications-rls");

const ids = {
  orgA: run.uuid(),
  orgB: run.uuid(),
  ticketA: run.uuid(),
  ticketA2: run.uuid(),
  ticketB: run.uuid(),
  notificationStaff1: run.uuid(),
  notificationStaff2: run.uuid(),
  notificationCustomer: run.uuid(),
  notificationCustomerUnviewable: run.uuid(),
  notificationNullTicket: run.uuid(),
  notificationSuspended: run.uuid(),
  notificationRemoved: run.uuid(),
  notificationCrossTenant: run.uuid(),
  notificationOutsider: run.uuid(),
} as const;

const orgASlug = run.slug("rls-a");
const orgBSlug = run.slug("rls-b");

let postgres: pg.Client;

let staff1: AuthenticatedTestUser;
let customer: AuthenticatedTestUser;
let suspended: AuthenticatedTestUser;
let removed: AuthenticatedTestUser;
let outsider: AuthenticatedTestUser;
let staff2: TestAuthUser;
let otherCustomer: TestAuthUser;
let customerB: TestAuthUser;

function claimsFor(sub: string): VerifiedClaims {
  return { sub, claims: { sub, role: "authenticated" } };
}

const userIds = () => [
  staff1.id,
  staff2.id,
  customer.id,
  otherCustomer.id,
  suspended.id,
  removed.id,
  outsider.id,
  customerB.id,
];

beforeAll(async () => {
  postgres = new pg.Client({ connectionString: directDatabaseUrl });
  await postgres.connect();

  staff1 = await run.createAuthenticatedUser({ key: "staff-one" });
  customer = await run.createAuthenticatedUser({ key: "customer" });
  suspended = await run.createAuthenticatedUser({ key: "suspended" });
  removed = await run.createAuthenticatedUser({ key: "removed" });
  outsider = await run.createAuthenticatedUser({ key: "outsider" });
  staff2 = await run.createConfirmedUser("staff-two");
  otherCustomer = await run.createConfirmedUser("other-customer");
  customerB = await run.createConfirmedUser("customer-b");

  run.trackOrganization(ids.orgA);
  run.trackOrganization(ids.orgB);
  for (const id of [ids.ticketA, ids.ticketA2, ids.ticketB]) {
    run.track("tickets", id);
  }
  for (const id of [
    ids.notificationStaff1,
    ids.notificationStaff2,
    ids.notificationCustomer,
    ids.notificationCustomerUnviewable,
    ids.notificationNullTicket,
    ids.notificationSuspended,
    ids.notificationRemoved,
    ids.notificationCrossTenant,
    ids.notificationOutsider,
  ]) {
    run.track("notifications", id);
  }

  await postgres.query(
    `insert into public.profiles (id, display_name) values
       ($1, 'Rls Staff One'), ($2, 'Rls Staff Two'), ($3, 'Rls Customer'),
       ($4, 'Rls Other Customer'), ($5, 'Rls Suspended'), ($6, 'Rls Removed'),
       ($7, 'Rls Outsider'), ($8, 'Rls Customer B')`,
    userIds(),
  );
  await postgres.query(
    `insert into public.organizations (id, name, slug, next_ticket_number) values
       ($1, 'Rls Org A', $3, 10),
       ($2, 'Rls Org B', $4, 10)`,
    [ids.orgA, ids.orgB, orgASlug, orgBSlug],
  );
  await postgres.query(
    `insert into public.memberships (organization_id, user_id, role, status) values
       ($1, $2, 'owner', 'active'),
       ($1, $3, 'agent', 'active'),
       ($1, $4, 'customer', 'active'),
       ($1, $5, 'customer', 'active'),
       ($1, $6, 'agent', 'suspended'),
       ($1, $7, 'agent', 'removed'),
       ($8, $9, 'owner', 'active'),
       ($8, $10, 'customer', 'active')`,
    [
      ids.orgA,
      staff1.id,
      staff2.id,
      customer.id,
      otherCustomer.id,
      suspended.id,
      removed.id,
      ids.orgB,
      outsider.id,
      customerB.id,
    ],
  );
  await postgres.query(
    `insert into public.tickets
       (id, organization_id, number, customer_user_id, assignee_user_id,
        subject, status)
     values
       ($1, $4, 1, $6, $7, 'Rls ticket A', 'open'),
       ($2, $4, 2, $8, $7, 'Rls ticket A2', 'open'),
       ($3, $5, 1, $9, $10, 'Rls ticket B', 'open')`,
    [
      ids.ticketA,
      ids.ticketA2,
      ids.ticketB,
      ids.orgA,
      ids.orgB,
      customer.id,
      staff1.id,
      otherCustomer.id,
      customerB.id,
      outsider.id,
    ],
  );
  await postgres.query(
    `insert into public.notifications
       (id, recipient_user_id, organization_id, ticket_id, type, payload)
     values
       ($1, $10, $15, $18, 'ticket.assigned', '{}'::jsonb),
       ($2, $11, $15, $18, 'ticket.assigned', '{}'::jsonb),
       ($3, $12, $15, $18, 'ticket.reply_public_staff', '{}'::jsonb),
       ($4, $12, $15, $19, 'ticket.reply_public_staff', '{}'::jsonb),
       ($5, $10, $15, null, 'ticket.status_changed', '{}'::jsonb),
       ($6, $13, $15, $18, 'ticket.assigned', '{}'::jsonb),
       ($7, $14, $15, $18, 'ticket.assigned', '{}'::jsonb),
       ($8, $10, $16, $20, 'ticket.assigned', '{}'::jsonb),
       ($9, $17, $16, $20, 'ticket.assigned', '{}'::jsonb)`,
    [
      ids.notificationStaff1,
      ids.notificationStaff2,
      ids.notificationCustomer,
      ids.notificationCustomerUnviewable,
      ids.notificationNullTicket,
      ids.notificationSuspended,
      ids.notificationRemoved,
      ids.notificationCrossTenant,
      ids.notificationOutsider,
      staff1.id,
      staff2.id,
      customer.id,
      suspended.id,
      removed.id,
      ids.orgA,
      ids.orgB,
      outsider.id,
      ids.ticketA,
      ids.ticketA2,
      ids.ticketB,
    ],
  );
  // Deterministic order for the keyset page: the org-level row is newer.
  await postgres.query(
    "update public.notifications set created_at = '2026-12-16T09:00:00Z' where id = $1",
    [ids.notificationStaff1],
  );
  await postgres.query(
    "update public.notifications set created_at = '2026-12-16T10:00:00Z' where id = $1",
    [ids.notificationNullTicket],
  );
});

afterAll(async () => {
  await run.cleanup({ db: postgres });
  await postgres?.end();
  await getPool().end();
});

async function visibleIds(
  user: AuthenticatedTestUser,
): Promise<readonly string[]> {
  const { data, error } = await user.client
    .from("notifications")
    .select("id")
    .order("id", { ascending: true });
  if (error) {
    throw new Error(error.message);
  }
  return (data ?? []).map((row) => row.id as string);
}

function sorted(values: readonly string[]): string[] {
  return [...values].sort();
}

describe("notifications RLS", () => {
  it("shows an active recipient only their own rows, including the NULL-ticket branch", async () => {
    expect(sorted(await visibleIds(staff1))).toEqual(
      sorted([ids.notificationStaff1, ids.notificationNullTicket]),
    );
    expect(sorted(await visibleIds(customer))).toEqual([
      ids.notificationCustomer,
    ]);
  });

  it("hides cross-tenant rows, unviewable tickets and inactive members", async () => {
    // notificationStaff1 is a staff row on the customer's own accessible
    // ticket: the shape an internal-note alert would take. The customer sees
    // none of it because the recipient predicate comes first.
    expect(await visibleIds(staff1)).not.toContain(ids.notificationCrossTenant);
    expect(await visibleIds(customer)).not.toContain(
      ids.notificationCustomerUnviewable,
    );
    expect(await visibleIds(customer)).not.toContain(ids.notificationStaff1);
    expect(await visibleIds(suspended)).toEqual([]);
    expect(await visibleIds(removed)).toEqual([]);
    expect(sorted(await visibleIds(outsider))).toEqual([
      ids.notificationOutsider,
    ]);
  });

  it("agrees with the tcktr_app policy for every user and notification", async () => {
    const users = userIds();
    const notifications = [
      ids.notificationStaff1,
      ids.notificationStaff2,
      ids.notificationCustomer,
      ids.notificationCustomerUnviewable,
      ids.notificationNullTicket,
      ids.notificationSuspended,
      ids.notificationRemoved,
      ids.notificationCrossTenant,
      ids.notificationOutsider,
    ];

    for (const userId of users) {
      for (const notificationId of notifications) {
        await postgres.query("begin");
        let authenticatedVerdict: boolean;
        try {
          await postgres.query("set local role authenticated");
          await setClaims(postgres, userId);
          const result = await postgres.query<{ allowed: boolean }>(
            "select private.can_read_notification($1) as allowed",
            [notificationId],
          );
          authenticatedVerdict = result.rows[0]?.allowed === true;
        } finally {
          await postgres.query("rollback");
        }

        const appVerdict = await withUserTransaction(
          claimsFor(userId),
          async (tx) => {
            const rows = await tx.execute<{ visible: boolean }>(
              sql`select exists(
                    select 1 from public.notifications where id = ${notificationId}
                  ) as visible`,
              "objects",
            );
            return rows[0]?.visible === true;
          },
        );

        expect(
          { userId, notificationId, verdict: authenticatedVerdict },
          `${userId} ${notificationId}`,
        ).toMatchObject({ verdict: appVerdict });
      }
    }
  });

  it("marks read only the caller's own rows through tcktr_app", async () => {
    const own = await withUserTransaction(claimsFor(staff1.id), (tx) =>
      tx.execute<{ id: string }>(
        sql`update public.notifications set read_at = now()
            where id = ${ids.notificationStaff1} returning id`,
        "objects",
      ),
    );
    expect(own.map((row) => row.id)).toEqual([ids.notificationStaff1]);

    for (const foreign of [ids.notificationStaff2, ids.notificationCustomer]) {
      const affected = await withUserTransaction(claimsFor(staff1.id), (tx) =>
        tx.execute<{ id: string }>(
          sql`update public.notifications set read_at = now()
              where id = ${foreign} returning id`,
          "objects",
        ),
      );
      expect(affected).toEqual([]);
    }
  });

  it("lets authenticated SELECT but never INSERT or UPDATE", async () => {
    async function asAuthenticated<T>(
      userId: string,
      action: () => Promise<T>,
    ): Promise<T> {
      await postgres.query("begin");
      try {
        await postgres.query("set local role authenticated");
        await setClaims(postgres, userId);
        return await action();
      } finally {
        await postgres.query("rollback");
      }
    }

    const selected = await asAuthenticated(staff1.id, () =>
      postgres.query<{ id: string }>(
        "select id from public.notifications where id = $1",
        [ids.notificationStaff1],
      ),
    );
    expect(selected.rows.map((row) => row.id)).toEqual([
      ids.notificationStaff1,
    ]);

    await expect(
      asAuthenticated(staff1.id, () =>
        postgres.query(
          `insert into public.notifications
             (recipient_user_id, organization_id, type, payload)
           values ($1, $2, 'ticket.assigned', '{}'::jsonb)`,
          [staff1.id, ids.orgA],
        ),
      ),
    ).rejects.toMatchObject({ code: "42501" });

    await expect(
      asAuthenticated(staff1.id, () =>
        postgres.query(
          "update public.notifications set read_at = now() where id = $1",
          [ids.notificationStaff1],
        ),
      ),
    ).rejects.toMatchObject({ code: "42501" });
  });

  it("publishes notifications to supabase_realtime", async () => {
    const { rows } = await postgres.query<{ tablename: string }>(
      `select tablename from pg_publication_tables
        where pubname = 'supabase_realtime'
          and schemaname = 'public'
          and tablename = 'notifications'`,
    );
    expect(rows.map((row) => row.tablename)).toEqual(["notifications"]);
  });
});

describe("notification operations under RLS", () => {
  beforeEach(async () => {
    mocks.getVerifiedClaims.mockReset();
    await postgres.query(
      "update public.notifications set read_at = null where organization_id = any($1::uuid[])",
      [[ids.orgA, ids.orgB]],
    );
  });

  it("lists the caller's rows newest first with a keyset cursor and server-derived DTO fields", async () => {
    mocks.getVerifiedClaims.mockResolvedValue(claimsFor(staff1.id));

    const firstPage = await listNotifications({ limit: 1 });
    expect(firstPage).toHaveLength(1);
    expect(firstPage[0]).toEqual({
      id: ids.notificationNullTicket,
      type: "ticket.status_changed",
      title: "Ticket status changed",
      organizationName: "Rls Org A",
      ticketNumber: null,
      href: `/o/${orgASlug}/tickets`,
      createdAt: "2026-12-16T10:00:00.000Z",
      cursorCreatedAt: "2026-12-16T10:00:00.000000Z",
      readAt: null,
    });

    const secondPage = await listNotifications({
      limit: 1,
      before: { createdAt: firstPage[0].createdAt, id: firstPage[0].id },
    });
    expect(secondPage.map((row) => row.id)).toEqual([ids.notificationStaff1]);
    expect(secondPage[0]).toMatchObject({
      title: "You were assigned TCK-1",
      ticketNumber: 1,
      href: `/o/${orgASlug}/tickets/1`,
    });
  });

  it("keeps the keyset cursor exact when rows share a millisecond", async () => {
    mocks.getVerifiedClaims.mockResolvedValue(claimsFor(staff1.id));
    const newer = run.uuid();
    const older = run.uuid();
    await postgres.query(
      `insert into public.notifications
         (id, recipient_user_id, organization_id, ticket_id, type, payload, created_at)
       values
         ($1, $3, $4, $5, 'ticket.assigned', '{}'::jsonb,
          '2026-12-16T11:00:00.123999Z'),
         ($2, $3, $4, $5, 'ticket.assigned', '{}'::jsonb,
          '2026-12-16T11:00:00.123456Z')`,
      [newer, older, staff1.id, ids.orgA, ids.ticketA],
    );

    try {
      const first = await listNotifications({ limit: 1 });
      expect(first[0].id).toBe(newer);
      // createdAt is millisecond display text; the cursor keeps microseconds.
      expect(first[0].createdAt).toBe("2026-12-16T11:00:00.123Z");
      expect(first[0].cursorCreatedAt).toBe("2026-12-16T11:00:00.123999Z");

      const second = await listNotifications({
        limit: 1,
        before: { createdAt: first[0].cursorCreatedAt, id: first[0].id },
      });
      expect(second.map((row) => row.id)).toEqual([older]);
    } finally {
      await postgres.query(
        "delete from public.notifications where id = any($1::uuid[])",
        [[newer, older]],
      );
    }
  });

  it("counts unread rows for the caller only", async () => {
    mocks.getVerifiedClaims.mockResolvedValue(claimsFor(staff1.id));
    expect(await getUnreadCount()).toBe(2);

    mocks.getVerifiedClaims.mockResolvedValue(claimsFor(customer.id));
    expect(await getUnreadCount()).toBe(1);

    mocks.getVerifiedClaims.mockResolvedValue(claimsFor(suspended.id));
    expect(await getUnreadCount()).toBe(0);
  });

  it("marks one own row read and leaves foreign rows alone", async () => {
    mocks.getVerifiedClaims.mockResolvedValue(claimsFor(staff1.id));

    expect(await markNotificationRead(ids.notificationStaff1)).toBe(true);
    expect(await getUnreadCount()).toBe(1);
    expect(await markNotificationRead(ids.notificationStaff1)).toBe(false);

    expect(await markNotificationRead(ids.notificationStaff2)).toBe(false);
    const foreign = await postgres.query<{ read_at: Date | null }>(
      "select read_at from public.notifications where id = $1",
      [ids.notificationStaff2],
    );
    expect(foreign.rows[0]?.read_at).toBeNull();
  });

  it("marks every unread own row in one organisation only", async () => {
    mocks.getVerifiedClaims.mockResolvedValue(claimsFor(staff1.id));

    expect(await markAllNotificationsRead(ids.orgA)).toBe(2);
    expect(await markAllNotificationsRead(ids.orgA)).toBe(0);
    expect(await markAllNotificationsRead(ids.orgB)).toBe(0);

    const customerRow = await postgres.query<{ read_at: Date | null }>(
      "select read_at from public.notifications where id = $1",
      [ids.notificationCustomer],
    );
    expect(customerRow.rows[0]?.read_at).toBeNull();
  });

  it("returns the neutral values without a session", async () => {
    mocks.getVerifiedClaims.mockResolvedValue(null);

    expect(await listNotifications({ limit: 10 })).toEqual([]);
    expect(await getUnreadCount()).toBe(0);
    expect(await markNotificationRead(ids.notificationStaff1)).toBe(false);
    expect(await markAllNotificationsRead(ids.orgA)).toBe(0);
  });
});
