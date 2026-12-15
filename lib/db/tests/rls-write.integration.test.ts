import { sql, type SQL } from "drizzle-orm";
import pg from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createIntegrationRun } from "../../../tests/support/integration-run";
import { getPool } from "../client";
import { withUserTransaction } from "../with-user-transaction";

const directDatabaseUrl = process.env.DIRECT_DATABASE_URL;

if (!directDatabaseUrl) {
  throw new Error(
    "integration tests need DIRECT_DATABASE_URL; run `pnpm db:start && pnpm db:reset && pnpm db:env`",
  );
}

const run = createIntegrationRun("rls-write");

// Fixtures owned by this run. Organisation A is the tenant
// under test; organisation B exists only to prove cross-tenant writes are
// filtered or rejected.
const ids = {
  ownerA: run.uuid(),
  ownerB: run.uuid(),
  staffA: run.uuid(),
  customerA: run.uuid(),
  target: run.uuid(),
  orgA: run.uuid(),
  orgB: run.uuid(),
  membershipOwnerA: run.uuid(),
  membershipStaffA: run.uuid(),
  membershipCustomerA: run.uuid(),
  membershipOwnerB: run.uuid(),
  membershipTarget: run.uuid(),
  ticketA: run.uuid(),
  notificationA: run.uuid(),
} as const;

const orgASlug = run.slug("org-a");
const orgBSlug = run.slug("org-b");

const profileIds = [
  ids.ownerA,
  ids.ownerB,
  ids.staffA,
  ids.customerA,
  ids.target,
];
const organizationIds = [ids.orgA, ids.orgB];

let postgres: pg.Client;

function claimsFor(sub: string) {
  return { sub, claims: { sub, role: "authenticated" } };
}

// Used only by the message_attachments lifecycle test below. Each call is
// its own user transaction, preserving the per-statement write-policy
// boundaries the separate wrappers had.
function asCustomer<T extends Record<string, unknown>>(
  query: SQL,
): Promise<T[]> {
  return withUserTransaction(claimsFor(ids.customerA), (tx) =>
    tx.execute<T>(query, "objects"),
  );
}

// Drizzle wraps driver failures, so the SQLSTATE lives on the cause chain.
async function sqlStateOf(run: () => Promise<unknown>): Promise<string> {
  try {
    await run();
  } catch (error) {
    let current: unknown = error;
    for (let depth = 0; depth < 5 && current; depth += 1) {
      if (
        typeof current === "object" &&
        current !== null &&
        "code" in current
      ) {
        const code = (current as { code?: unknown }).code;
        if (typeof code === "string") {
          return code;
        }
      }
      current = current instanceof Error ? current.cause : undefined;
    }
    throw error;
  }
  throw new Error("expected the statement to be rejected, but it succeeded");
}

beforeAll(async () => {
  postgres = new pg.Client({ connectionString: directDatabaseUrl });
  await postgres.connect();

  for (const id of profileIds) {
    run.trackProfile(id);
  }
  for (const id of organizationIds) {
    run.trackOrganization(id);
  }
  for (const id of [
    ids.membershipOwnerA,
    ids.membershipStaffA,
    ids.membershipCustomerA,
    ids.membershipOwnerB,
    ids.membershipTarget,
  ]) {
    run.track("memberships", id);
  }
  run.track("organization_slugs", orgASlug);
  run.track("organization_slugs", orgBSlug);
  run.track("tickets", ids.ticketA);
  run.track("notifications", ids.notificationA);

  await postgres.query(
    `insert into public.profiles (id, display_name) values
       ($1, 'Owner A'),
       ($2, 'Owner B'),
       ($3, 'Staff A'),
       ($4, 'Customer A'),
       ($5, 'Target Member')`,
    profileIds,
  );
  await postgres.query(
    `insert into public.organizations (id, name, slug) values
       ($1, 'Write Organisation A', $3),
       ($2, 'Write Organisation B', $4)`,
    [...organizationIds, orgASlug, orgBSlug],
  );
  await postgres.query(
    `insert into public.organization_slugs (slug, organization_id) values
       ($3, $1),
       ($4, $2)`,
    [...organizationIds, orgASlug, orgBSlug],
  );
  await postgres.query(
    `insert into public.memberships (id, organization_id, user_id, role, status) values
       ($1, $6, $8, 'owner', 'active'),
       ($2, $6, $9, 'agent', 'active'),
       ($3, $6, $10, 'customer', 'active'),
       ($4, $7, $11, 'owner', 'active'),
       ($5, $6, $12, 'customer', 'active')`,
    [
      ids.membershipOwnerA,
      ids.membershipStaffA,
      ids.membershipCustomerA,
      ids.membershipOwnerB,
      ids.membershipTarget,
      ids.orgA,
      ids.orgB,
      ids.ownerA,
      ids.staffA,
      ids.customerA,
      ids.ownerB,
      ids.target,
    ],
  );
  await postgres.query(
    `insert into public.tickets (
       id, organization_id, number, customer_user_id, assignee_user_id, subject, status
     ) values ($1, $2, 1, $3, $4, 'Seeded ticket', 'open')`,
    [ids.ticketA, ids.orgA, ids.customerA, ids.staffA],
  );
  await postgres.query(
    `insert into public.notifications (
       id, recipient_user_id, organization_id, ticket_id, type, payload
     ) values ($1, $2, $3, $4, 'ticket.created', '{}'::jsonb)`,
    [ids.notificationA, ids.customerA, ids.orgA, ids.ticketA],
  );
});

afterAll(async () => {
  await run.cleanup({ db: postgres });
  await postgres?.end();
  await getPool().end();
});

describe("RLS write policies", () => {
  it("memberships: an owner updates a member in their tenant, a foreign owner affects nothing", async () => {
    const updated = await withUserTransaction(claimsFor(ids.ownerA), (tx) =>
      tx.execute<{ id: string }>(
        sql`update public.memberships set role = 'agent'
            where id = ${ids.membershipTarget} returning id`,
        "objects",
      ),
    );
    expect(updated.map((row) => row.id)).toEqual([ids.membershipTarget]);

    const foreign = await withUserTransaction(claimsFor(ids.ownerA), (tx) =>
      tx.execute<{ id: string }>(
        sql`update public.memberships set role = 'admin'
            where id = ${ids.membershipOwnerB} returning id`,
        "objects",
      ),
    );
    expect(foreign).toEqual([]);
  });

  it("invitations: an owner inserts into their tenant, an agent is rejected", async () => {
    const inserted = await withUserTransaction(claimsFor(ids.ownerA), (tx) =>
      tx.execute<{ id: string }>(
        sql`insert into public.invitations
              (organization_id, email, role, token_hash, invited_by)
            values (${ids.orgA}, 'f4-invite@example.test', 'agent', 'f4-token-owner', ${ids.ownerA})
            returning id`,
        "objects",
      ),
    );
    expect(inserted).toHaveLength(1);
    run.track("invitations", inserted[0].id);

    expect(
      await sqlStateOf(() =>
        withUserTransaction(claimsFor(ids.staffA), (tx) =>
          tx.execute(
            sql`insert into public.invitations
                  (organization_id, email, role, token_hash, invited_by)
                values (${ids.orgA}, 'f4-invite-staff@example.test', 'agent', 'f4-token-staff', ${ids.staffA})`,
          ),
        ),
      ),
    ).toBe("42501");
  });

  it("tickets: a customer creates their own ticket, but cannot create one for someone else", async () => {
    const inserted = await withUserTransaction(claimsFor(ids.customerA), (tx) =>
      tx.execute<{ id: string }>(
        sql`insert into public.tickets
              (organization_id, number, customer_user_id, subject, status)
            values (${ids.orgA}, 2, ${ids.customerA}, 'Customer ticket', 'open')
            returning id`,
        "objects",
      ),
    );
    expect(inserted).toHaveLength(1);
    run.track("tickets", inserted[0].id);

    expect(
      await sqlStateOf(() =>
        withUserTransaction(claimsFor(ids.staffA), (tx) =>
          tx.execute(
            sql`insert into public.tickets
                  (organization_id, number, customer_user_id, subject, status)
                values (${ids.orgA}, 3, ${ids.customerA}, 'Staff impersonation', 'open')`,
          ),
        ),
      ),
    ).toBe("42501");
  });

  it("messages: a customer posts a public reply, but cannot post an internal note", async () => {
    const inserted = await withUserTransaction(claimsFor(ids.customerA), (tx) =>
      tx.execute<{ id: string }>(
        sql`insert into public.messages
              (organization_id, ticket_id, author_user_id, visibility, body)
            values (${ids.orgA}, ${ids.ticketA}, ${ids.customerA}, 'public', 'Customer reply')
            returning id`,
        "objects",
      ),
    );
    expect(inserted).toHaveLength(1);
    run.track("messages", inserted[0].id);

    expect(
      await sqlStateOf(() =>
        withUserTransaction(claimsFor(ids.customerA), (tx) =>
          tx.execute(
            sql`insert into public.messages
                  (organization_id, ticket_id, author_user_id, visibility, body)
                values (${ids.orgA}, ${ids.ticketA}, ${ids.customerA}, 'internal', 'Customer internal note')`,
          ),
        ),
      ),
    ).toBe("42501");
  });

  it("message_attachments: a member uploads, verifies and binds in their tenant, a foreign tenant insert is rejected", async () => {
    const attachmentId = run.uuid();
    run.track("message_attachments", attachmentId);
    run.trackAttachmentPath(attachmentId);
    const inserted = await asCustomer<{ id: string }>(
      sql`insert into public.message_attachments
              (id, organization_id, uploaded_by, storage_path, original_filename, content_type, size_bytes, status)
            values (${attachmentId}, ${ids.orgA}, ${ids.customerA}, ${attachmentId}, 'pending-a.txt', 'text/plain', 10, 'pending')
            returning id`,
    );
    expect(inserted.map((row) => row.id)).toEqual([attachmentId]);

    const verified = await asCustomer<{ id: string }>(
      sql`update public.message_attachments
               set verified_at = now()
             where id = ${attachmentId}
             returning id`,
    );
    expect(verified.map((row) => row.id)).toEqual([attachmentId]);

    const reply = await asCustomer<{ id: string }>(
      sql`insert into public.messages
              (organization_id, ticket_id, author_user_id, visibility, body)
            values (${ids.orgA}, ${ids.ticketA}, ${ids.customerA}, 'public', 'Attachment reply')
            returning id`,
    );
    expect(reply).toHaveLength(1);
    run.track("messages", reply[0].id);

    const bound = await asCustomer<{ id: string }>(
      sql`update public.message_attachments
               set status = 'available', message_id = ${reply[0].id}
             where id = ${attachmentId}
             returning id`,
    );
    expect(bound.map((row) => row.id)).toEqual([attachmentId]);

    const stored = await postgres.query<{
      status: string;
      verified_at: Date | null;
      message_id: string | null;
    }>(
      "select status, verified_at, message_id from public.message_attachments where id = $1",
      [attachmentId],
    );
    expect(stored.rows[0]?.status).toBe("available");
    expect(stored.rows[0]?.verified_at).not.toBeNull();
    expect(stored.rows[0]?.message_id).toBe(reply[0].id);

    const quota = await postgres.query<{ storage_used_bytes: string }>(
      "select storage_used_bytes from public.organizations where id = $1",
      [ids.orgA],
    );
    expect(Number(quota.rows[0].storage_used_bytes)).toBe(10);

    const foreignId = run.uuid();
    expect(
      await sqlStateOf(() =>
        asCustomer<{ id: string }>(
          sql`insert into public.message_attachments
                  (id, organization_id, uploaded_by, storage_path, original_filename, content_type, size_bytes, status)
                values (${foreignId}, ${ids.orgB}, ${ids.customerA}, ${foreignId}, 'pending-b.txt', 'text/plain', 10, 'pending')`,
        ),
      ),
    ).toBe("42501");
  });

  it("audit_events: staff append a ticket event, a customer cannot append a system event", async () => {
    const inserted = await withUserTransaction(claimsFor(ids.staffA), (tx) =>
      tx.execute<{ id: string }>(
        sql`insert into public.audit_events
              (organization_id, ticket_id, actor_user_id, actor_type, entity_type, entity_id, event_type, payload)
            values (${ids.orgA}, ${ids.ticketA}, ${ids.staffA}, 'user', 'ticket', ${ids.ticketA}, 'ticket.status_changed', '{}'::jsonb)
            returning id`,
        "objects",
      ),
    );
    expect(inserted).toHaveLength(1);
    run.track("audit_events", inserted[0].id);

    expect(
      await sqlStateOf(() =>
        withUserTransaction(claimsFor(ids.customerA), (tx) =>
          tx.execute(
            sql`insert into public.audit_events
                  (organization_id, ticket_id, actor_user_id, actor_type, entity_type, entity_id, event_type, payload)
                values (${ids.orgA}, ${ids.ticketA}, null, 'system', 'ticket', ${ids.ticketA}, 'ticket.status_changed', '{}'::jsonb)`,
          ),
        ),
      ),
    ).toBe("42501");
  });

  it("notifications: a recipient marks their own notification read, and a non-recipient affects nothing", async () => {
    const updated = await withUserTransaction(claimsFor(ids.customerA), (tx) =>
      tx.execute<{ id: string }>(
        sql`update public.notifications set read_at = now()
            where id = ${ids.notificationA} returning id`,
        "objects",
      ),
    );
    expect(updated.map((row) => row.id)).toEqual([ids.notificationA]);

    const foreign = await withUserTransaction(claimsFor(ids.staffA), (tx) =>
      tx.execute<{ id: string }>(
        sql`update public.notifications set read_at = now()
            where id = ${ids.notificationA} returning id`,
        "objects",
      ),
    );
    expect(foreign).toEqual([]);
  });
});
