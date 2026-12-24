import { SQL } from "drizzle-orm";
import { PgDialect } from "drizzle-orm/pg-core";
import pg from "pg";
import {
  afterAll,
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
} from "vitest";
import {
  configureTestPool,
  getPool,
  resetTestPoolConfig,
} from "@/lib/db/client";
import {
  withUserTransaction,
  type DbTransaction,
} from "@/lib/db/with-user-transaction";
import {
  ConflictError,
  ForbiddenError,
  NotFoundError,
  RateLimitError,
  UnauthenticatedError,
  ValidationError,
  VersionConflictError,
} from "@/lib/observability/errors";
import { createIntegrationRun } from "@/tests/support/integration-run";
import { listThreadMessages } from "@/features/conversations/queries";
import { createReply, insertReply } from "@/features/conversations/mutations";
import type { ReplyInput } from "@/features/conversations/schemas";
import { listTickets } from "@/features/tickets/queries";
import { parseQueueSearchParams } from "@/features/tickets/schemas";
import { claimsFor, waitForApplicationLock } from "@/tests/support/attachments";

const directDatabaseUrl = process.env.DIRECT_DATABASE_URL;

if (!directDatabaseUrl) {
  throw new Error(
    "integration tests need DIRECT_DATABASE_URL; run `pnpm db:start && pnpm db:reset && pnpm db:env`",
  );
}

const run = createIntegrationRun("conversations-mutations");
const APP_NAME = `conv-mutations-${run.id}`;
const SEEDED_UPDATED_AT = "2026-12-01T11:00:00.000Z";

let postgres: pg.Client;

type Workspace = {
  organizationId: string;
  ownerId: string;
  secondStaffId: string;
  customerAId: string;
  customerBId: string;
  otherOrganizationId: string;
  otherOrgOwnerId: string;
  otherOrgCustomerId: string;
  openTicketId: string;
  waitingTicketId: string;
  resolvedTicketId: string;
  closedTicketId: string;
  customerBTicketId: string;
  otherOrgTicketId: string;
};

async function seedWorkspace(): Promise<Workspace> {
  const slug = run.slug("reply-org");
  const otherSlug = run.slug("reply-other-org");

  const workspace: Workspace = {
    organizationId: run.uuid(),
    ownerId: run.uuid(),
    secondStaffId: run.uuid(),
    customerAId: run.uuid(),
    customerBId: run.uuid(),
    otherOrganizationId: run.uuid(),
    otherOrgOwnerId: run.uuid(),
    otherOrgCustomerId: run.uuid(),
    openTicketId: run.uuid(),
    waitingTicketId: run.uuid(),
    resolvedTicketId: run.uuid(),
    closedTicketId: run.uuid(),
    customerBTicketId: run.uuid(),
    otherOrgTicketId: run.uuid(),
  };

  run.trackOrganization(workspace.organizationId);
  run.trackOrganization(workspace.otherOrganizationId);
  for (const userId of [
    workspace.ownerId,
    workspace.secondStaffId,
    workspace.customerAId,
    workspace.customerBId,
    workspace.otherOrgOwnerId,
    workspace.otherOrgCustomerId,
  ]) {
    run.trackProfile(userId);
  }
  for (const ticketId of [
    workspace.openTicketId,
    workspace.waitingTicketId,
    workspace.resolvedTicketId,
    workspace.closedTicketId,
    workspace.customerBTicketId,
    workspace.otherOrgTicketId,
  ]) {
    run.track("tickets", ticketId);
  }

  await postgres.query(
    `insert into public.profiles (id, display_name) values
       ($1, 'Reply Owner'),
       ($2, 'Reply Agent'),
       ($3, 'Reply Customer A'),
       ($4, 'Reply Customer B'),
       ($5, 'Other Owner'),
       ($6, 'Other Customer')`,
    [
      workspace.ownerId,
      workspace.secondStaffId,
      workspace.customerAId,
      workspace.customerBId,
      workspace.otherOrgOwnerId,
      workspace.otherOrgCustomerId,
    ],
  );
  await postgres.query(
    `insert into public.organizations (id, name, slug, next_ticket_number) values
       ($1, 'Reply Org', $3, 6),
       ($2, 'Other Reply Org', $4, 2)`,
    [workspace.organizationId, workspace.otherOrganizationId, slug, otherSlug],
  );
  await postgres.query(
    `insert into public.organization_slugs (slug, organization_id) values
       ($1, $3),
       ($2, $4)`,
    [slug, otherSlug, workspace.organizationId, workspace.otherOrganizationId],
  );
  await postgres.query(
    `insert into public.memberships (organization_id, user_id, role, status) values
       ($1, $2, 'owner', 'active'),
       ($1, $3, 'agent', 'active'),
       ($1, $4, 'customer', 'active'),
       ($1, $5, 'customer', 'active'),
       ($6, $7, 'owner', 'active'),
       ($6, $8, 'customer', 'active')`,
    [
      workspace.organizationId,
      workspace.ownerId,
      workspace.secondStaffId,
      workspace.customerAId,
      workspace.customerBId,
      workspace.otherOrganizationId,
      workspace.otherOrgOwnerId,
      workspace.otherOrgCustomerId,
    ],
  );
  await postgres.query(
    `insert into public.tickets
       (id, organization_id, number, customer_user_id, subject, status,
        priority, created_at, updated_at, resolved_at, closed_at)
     values
       ($1, $7, 1, $8, 'Open ticket', 'open', 'normal',
        '2026-12-01T10:00:00Z', $12, null, null),
       ($2, $7, 2, $8, 'Waiting ticket', 'waiting_for_customer', 'normal',
        '2026-12-01T10:00:00Z', $12, null, null),
       ($3, $7, 3, $8, 'Resolved ticket', 'resolved', 'normal',
        '2026-12-01T10:00:00Z', $12, '2026-12-02T10:00:00Z', null),
       ($4, $7, 4, $8, 'Closed ticket', 'closed', 'normal',
        '2026-12-01T10:00:00Z', $12, null, '2026-12-02T11:00:00Z'),
       ($5, $7, 5, $9, 'Other customer ticket', 'open', 'normal',
        '2026-12-01T10:00:00Z', $12, null, null),
       ($6, $10, 1, $11, 'Other org ticket', 'open', 'normal',
        '2026-12-01T10:00:00Z', $12, null, null)`,
    [
      workspace.openTicketId,
      workspace.waitingTicketId,
      workspace.resolvedTicketId,
      workspace.closedTicketId,
      workspace.customerBTicketId,
      workspace.otherOrgTicketId,
      workspace.organizationId,
      workspace.customerAId,
      workspace.customerBId,
      workspace.otherOrganizationId,
      workspace.otherOrgCustomerId,
      SEEDED_UPDATED_AT,
    ],
  );

  return workspace;
}

function replyInput(overrides: Partial<ReplyInput> = {}): ReplyInput {
  return {
    body: "A reply body",
    visibility: "public",
    idempotencyKey: run.uuid(),
    version: 1,
    ...overrides,
  };
}

async function ticketState(ticketId: string) {
  const result = await postgres.query<{
    status: string;
    version: number;
    resolved_at: Date | null;
    updated_at: Date;
  }>(
    `select status, version, resolved_at, updated_at
       from public.tickets where id = $1`,
    [ticketId],
  );
  return result.rows[0];
}

async function messageCount(ticketId: string): Promise<number> {
  const result = await postgres.query<{ total: string }>(
    "select count(*)::text as total from public.messages where ticket_id = $1",
    [ticketId],
  );
  return Number(result.rows[0].total);
}

async function messageRows(ticketId: string) {
  const result = await postgres.query<{
    id: string;
    organization_id: string;
    ticket_id: string;
    author_user_id: string;
    visibility: string;
    body: string;
    idempotency_key: string | null;
  }>(
    `select id, organization_id, ticket_id, author_user_id, visibility, body,
            idempotency_key
       from public.messages where ticket_id = $1 order by created_at asc, id asc`,
    [ticketId],
  );
  return result.rows;
}

async function auditRowsFor(ticketId: string) {
  const result = await postgres.query<{
    organization_id: string;
    ticket_id: string | null;
    actor_user_id: string | null;
    actor_type: string;
    entity_type: string;
    entity_id: string;
    event_type: string;
    payload: Record<string, unknown>;
  }>(
    `select organization_id, ticket_id, actor_user_id, actor_type, entity_type,
            entity_id, event_type, payload
       from public.audit_events where ticket_id = $1 order by created_at asc`,
    [ticketId],
  );
  return result.rows;
}

async function clearRateLimitCounters(
  userIds: readonly string[],
): Promise<void> {
  if (userIds.length === 0) {
    return;
  }
  await postgres.query(
    "delete from private.rate_limit_counters where user_id = any($1::uuid[])",
    [[...userIds]],
  );
}

beforeAll(async () => {
  configureTestPool({ max: 1, applicationName: APP_NAME });
  postgres = new pg.Client({ connectionString: directDatabaseUrl });
  await postgres.connect();
});

beforeEach(async () => {
  await clearRateLimitCounters(run.ownedIds().userIds);
});

afterEach(async () => {
  await clearRateLimitCounters(run.ownedIds().userIds);
});

afterAll(async () => {
  try {
    await clearRateLimitCounters(run.ownedIds().userIds);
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

describe("createReply authorization and validation", () => {
  it("rejects missing claims and malformed input before any write", async () => {
    const workspace = await seedWorkspace();
    const valid = replyInput();

    await expect(
      createReply(
        null,
        workspace.organizationId,
        workspace.openTicketId,
        valid,
      ),
    ).rejects.toBeInstanceOf(UnauthenticatedError);

    for (const input of [
      { ...valid, body: "   " },
      { ...valid, body: "a".repeat(10_001) },
      { ...valid, visibility: "friends" as ReplyInput["visibility"] },
      { ...valid, idempotencyKey: "not-a-uuid" },
    ]) {
      await expect(
        createReply(
          claimsFor(workspace.customerAId),
          workspace.organizationId,
          workspace.openTicketId,
          input,
        ),
      ).rejects.toBeInstanceOf(ValidationError);
    }

    expect(await messageCount(workspace.openTicketId)).toBe(0);
  });

  it("hides another customer's ticket and another organisation's ticket", async () => {
    const workspace = await seedWorkspace();

    await expect(
      createReply(
        claimsFor(workspace.customerAId),
        workspace.organizationId,
        workspace.customerBTicketId,
        replyInput(),
      ),
    ).rejects.toBeInstanceOf(NotFoundError);

    await expect(
      createReply(
        claimsFor(workspace.ownerId),
        workspace.organizationId,
        workspace.otherOrgTicketId,
        replyInput(),
      ),
    ).rejects.toBeInstanceOf(NotFoundError);

    await expect(
      createReply(
        claimsFor(workspace.otherOrgOwnerId),
        workspace.organizationId,
        workspace.openTicketId,
        replyInput(),
      ),
    ).rejects.toBeInstanceOf(NotFoundError);

    await expect(
      createReply(
        claimsFor(run.uuid()),
        workspace.organizationId,
        workspace.openTicketId,
        replyInput(),
      ),
    ).rejects.toBeInstanceOf(NotFoundError);

    expect(await messageCount(workspace.openTicketId)).toBe(0);
    expect(await messageCount(workspace.customerBTicketId)).toBe(0);
    expect(await messageCount(workspace.otherOrgTicketId)).toBe(0);
  });
});

describe("createReply by staff", () => {
  it("adds a staff public reply on open, waiting and resolved without changing status", async () => {
    const workspace = await seedWorkspace();

    for (const [ticketId, status] of [
      [workspace.openTicketId, "open"],
      [workspace.waitingTicketId, "waiting_for_customer"],
      [workspace.resolvedTicketId, "resolved"],
    ] as const) {
      const result = await createReply(
        claimsFor(workspace.ownerId),
        workspace.organizationId,
        ticketId,
        replyInput({ body: `Staff reply on ${status}` }),
      );

      expect(result.reopened).toBe(false);
      expect(result.message).toMatchObject({
        body: `Staff reply on ${status}`,
        visibility: "public",
        author: { displayName: "Reply Owner", isDeleted: false },
      });

      const state = await ticketState(ticketId);
      expect(state.status).toBe(status);
      expect(state.version).toBe(1);
      expect(new Date(state.updated_at).toISOString()).not.toBe(
        SEEDED_UPDATED_AT,
      );
      expect(await auditRowsFor(ticketId)).toHaveLength(0);
    }
  });

  it("adds an internal note without touching the ticket or the customer thread", async () => {
    const workspace = await seedWorkspace();

    const result = await createReply(
      claimsFor(workspace.secondStaffId),
      workspace.organizationId,
      workspace.openTicketId,
      replyInput({
        body: "Only staff can see this",
        visibility: "internal",
      }),
    );

    expect(result.reopened).toBe(false);
    expect(result.message.visibility).toBe("internal");

    const rows = await messageRows(workspace.openTicketId);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      author_user_id: workspace.secondStaffId,
      visibility: "internal",
      body: "Only staff can see this",
    });

    const state = await ticketState(workspace.openTicketId);
    expect(state.status).toBe("open");
    expect(state.version).toBe(1);
    expect(new Date(state.updated_at).toISOString()).toBe(SEEDED_UPDATED_AT);
    expect(await auditRowsFor(workspace.openTicketId)).toHaveLength(0);

    const customerThread = (
      await listThreadMessages(
        claimsFor(workspace.customerAId),
        workspace.organizationId,
        workspace.openTicketId,
      )
    ).messages;
    expect(customerThread.map((message) => message.body)).not.toContain(
      "Only staff can see this",
    );
  });
});

describe("createReply by a customer", () => {
  it("leaves an open ticket's status and version unchanged", async () => {
    const workspace = await seedWorkspace();

    const result = await createReply(
      claimsFor(workspace.customerAId),
      workspace.organizationId,
      workspace.openTicketId,
      replyInput({ body: "Customer reply" }),
    );

    expect(result.reopened).toBe(false);
    expect(result.message).toMatchObject({
      body: "Customer reply",
      visibility: "public",
      author: { displayName: "Reply Customer A", isDeleted: false },
    });

    const state = await ticketState(workspace.openTicketId);
    expect(state.status).toBe("open");
    expect(state.version).toBe(1);
    expect(new Date(state.updated_at).toISOString()).not.toBe(
      SEEDED_UPDATED_AT,
    );
    expect(await auditRowsFor(workspace.openTicketId)).toHaveLength(0);
  });

  it("reopens waiting and resolved tickets with one status event and a version bump", async () => {
    const workspace = await seedWorkspace();

    for (const [ticketId, fromStatus] of [
      [workspace.waitingTicketId, "waiting_for_customer"],
      [workspace.resolvedTicketId, "resolved"],
    ] as const) {
      const result = await createReply(
        claimsFor(workspace.customerAId),
        workspace.organizationId,
        ticketId,
        replyInput({ body: `Customer reply on ${fromStatus}` }),
      );

      expect(result.reopened).toBe(true);
      expect(await messageCount(ticketId)).toBe(1);

      const state = await ticketState(ticketId);
      expect(state.status).toBe("open");
      expect(state.resolved_at).toBeNull();
      expect(state.version).toBe(2);

      const audit = await auditRowsFor(ticketId);
      expect(audit).toHaveLength(1);
      expect(audit[0]).toEqual({
        organization_id: workspace.organizationId,
        ticket_id: ticketId,
        actor_user_id: workspace.customerAId,
        actor_type: "user",
        entity_type: "ticket",
        entity_id: ticketId,
        event_type: "ticket.status_changed",
        payload: { from_status: fromStatus, to_status: "open" },
      });
    }
  });

  it("advances updated_at and list ordering when a customer reply reopens a ticket", async () => {
    const workspace = await seedWorkspace();
    const before = await ticketState(workspace.resolvedTicketId);

    const result = await createReply(
      claimsFor(workspace.customerAId),
      workspace.organizationId,
      workspace.resolvedTicketId,
      replyInput({ body: "Customer reopening reply" }),
    );

    expect(result.reopened).toBe(true);

    const state = await ticketState(workspace.resolvedTicketId);
    expect(state.status).toBe("open");
    expect(state.version).toBe(2);
    expect(state.resolved_at).toBeNull();
    expect(new Date(state.updated_at).getTime()).toBeGreaterThan(
      new Date(before.updated_at).getTime(),
    );

    const audit = await auditRowsFor(workspace.resolvedTicketId);
    expect(audit).toHaveLength(1);
    expect(audit[0]).toEqual({
      organization_id: workspace.organizationId,
      ticket_id: workspace.resolvedTicketId,
      actor_user_id: workspace.customerAId,
      actor_type: "user",
      entity_type: "ticket",
      entity_id: workspace.resolvedTicketId,
      event_type: "ticket.status_changed",
      payload: { from_status: "resolved", to_status: "open" },
    });

    const list = await listTickets(
      claimsFor(workspace.customerAId),
      workspace.organizationId,
      parseQueueSearchParams({}),
    );
    const reopenedIndex = list.rows.findIndex(
      (row) => row.id === workspace.resolvedTicketId,
    );
    const untouchedIndex = list.rows.findIndex(
      (row) => row.id === workspace.closedTicketId,
    );
    expect(reopenedIndex).toBeGreaterThanOrEqual(0);
    expect(untouchedIndex).toBeGreaterThanOrEqual(0);
    expect(reopenedIndex).toBeLessThan(untouchedIndex);
  });

  it("rejects a customer's internal note", async () => {
    const workspace = await seedWorkspace();

    await expect(
      createReply(
        claimsFor(workspace.customerAId),
        workspace.organizationId,
        workspace.openTicketId,
        replyInput({ visibility: "internal" }),
      ),
    ).rejects.toBeInstanceOf(ForbiddenError);

    expect(await messageCount(workspace.openTicketId)).toBe(0);
  });
});

describe("createReply on a closed ticket", () => {
  it("rejects the closed matrix without writing anything", async () => {
    const workspace = await seedWorkspace();
    const before = await ticketState(workspace.closedTicketId);

    const cases = [
      {
        claims: claimsFor(workspace.customerAId),
        visibility: "public" as const,
        error: ConflictError,
      },
      {
        claims: claimsFor(workspace.ownerId),
        visibility: "public" as const,
        error: ConflictError,
      },
      {
        claims: claimsFor(workspace.ownerId),
        visibility: "internal" as const,
        error: ConflictError,
      },
      {
        claims: claimsFor(workspace.customerAId),
        visibility: "internal" as const,
        error: ForbiddenError,
      },
    ];

    for (const closedCase of cases) {
      await expect(
        createReply(
          closedCase.claims,
          workspace.organizationId,
          workspace.closedTicketId,
          replyInput({ visibility: closedCase.visibility }),
        ),
      ).rejects.toBeInstanceOf(closedCase.error);
    }

    const after = await ticketState(workspace.closedTicketId);
    expect(after).toEqual(before);
    expect(await messageCount(workspace.closedTicketId)).toBe(0);
    expect(await auditRowsFor(workspace.closedTicketId)).toHaveLength(0);
  });
});

describe("createReply version conflicts", () => {
  it("rejects a stale customer reply with nothing written", async () => {
    const workspace = await seedWorkspace();
    const before = await ticketState(workspace.waitingTicketId);

    await expect(
      createReply(
        claimsFor(workspace.customerAId),
        workspace.organizationId,
        workspace.waitingTicketId,
        replyInput({ body: "Stale reply", version: 999 }),
      ),
    ).rejects.toBeInstanceOf(VersionConflictError);

    expect(await ticketState(workspace.waitingTicketId)).toEqual(before);
    expect(await messageCount(workspace.waitingTicketId)).toBe(0);
    expect(await auditRowsFor(workspace.waitingTicketId)).toHaveLength(0);
  });

  it("rejects a stale staff reply with nothing written", async () => {
    const workspace = await seedWorkspace();
    const before = await ticketState(workspace.openTicketId);

    await expect(
      createReply(
        claimsFor(workspace.ownerId),
        workspace.organizationId,
        workspace.openTicketId,
        replyInput({
          body: "Stale staff reply",
          visibility: "internal",
          version: 999,
        }),
      ),
    ).rejects.toBeInstanceOf(VersionConflictError);

    expect(await ticketState(workspace.openTicketId)).toEqual(before);
    expect(await messageCount(workspace.openTicketId)).toBe(0);
    expect(await auditRowsFor(workspace.openTicketId)).toHaveLength(0);
  });

  it("checks closed before version and authorization before closed", async () => {
    const workspace = await seedWorkspace();
    const before = await ticketState(workspace.closedTicketId);

    const staffPublic = await createReply(
      claimsFor(workspace.ownerId),
      workspace.organizationId,
      workspace.closedTicketId,
      replyInput({ body: "Closed staff", version: 999 }),
    ).catch((caught: unknown) => caught);
    expect(staffPublic).toBeInstanceOf(ConflictError);
    expect(staffPublic).not.toBeInstanceOf(VersionConflictError);
    if (!(staffPublic instanceof ConflictError)) {
      throw new Error("expected a coded closed conflict");
    }
    expect(staffPublic.code).toBe("ticket_closed");

    const staffInternal = await createReply(
      claimsFor(workspace.ownerId),
      workspace.organizationId,
      workspace.closedTicketId,
      replyInput({
        body: "Closed internal",
        visibility: "internal",
        version: 999,
      }),
    ).catch((caught: unknown) => caught);
    expect(staffInternal).toBeInstanceOf(ConflictError);
    expect(staffInternal).not.toBeInstanceOf(VersionConflictError);

    const customerPublic = await createReply(
      claimsFor(workspace.customerAId),
      workspace.organizationId,
      workspace.closedTicketId,
      replyInput({ body: "Closed customer", version: 999 }),
    ).catch((caught: unknown) => caught);
    expect(customerPublic).toBeInstanceOf(ConflictError);
    expect(customerPublic).not.toBeInstanceOf(VersionConflictError);

    const customerInternal = await createReply(
      claimsFor(workspace.customerAId),
      workspace.organizationId,
      workspace.closedTicketId,
      replyInput({
        body: "Closed internal",
        visibility: "internal",
        version: 999,
      }),
    ).catch((caught: unknown) => caught);
    expect(customerInternal).toBeInstanceOf(ForbiddenError);

    const staleOpen = await createReply(
      claimsFor(workspace.customerAId),
      workspace.organizationId,
      workspace.openTicketId,
      replyInput({ body: "Stale open", version: 999 }),
    ).catch((caught: unknown) => caught);
    expect(staleOpen).toBeInstanceOf(VersionConflictError);

    expect(await ticketState(workspace.closedTicketId)).toEqual(before);
    expect(await messageCount(workspace.closedTicketId)).toBe(0);
    expect(await messageCount(workspace.openTicketId)).toBe(0);
  });

  it("returns VersionConflictError before the limiter at the 30-message limit", async () => {
    const workspace = await seedWorkspace();
    for (let index = 0; index < 30; index += 1) {
      await createReply(
        claimsFor(workspace.ownerId),
        workspace.organizationId,
        workspace.openTicketId,
        replyInput({
          body: `Message ${index + 1}`,
          visibility: index % 2 === 0 ? "public" : "internal",
        }),
      );
    }
    expect(await messageCount(workspace.openTicketId)).toBe(30);

    await expect(
      createReply(
        claimsFor(workspace.ownerId),
        workspace.organizationId,
        workspace.openTicketId,
        replyInput({ body: "Message 31 stale", version: 999 }),
      ),
    ).rejects.toBeInstanceOf(VersionConflictError);

    expect(await messageCount(workspace.openTicketId)).toBe(30);
  });
});

describe("createReply idempotency and ordering", () => {
  it("replays one key without a second row, status change or audit event", async () => {
    const workspace = await seedWorkspace();
    const idempotencyKey = run.uuid();

    const first = await createReply(
      claimsFor(workspace.customerAId),
      workspace.organizationId,
      workspace.waitingTicketId,
      replyInput({ idempotencyKey, body: "Original body" }),
    );
    const replay = await createReply(
      claimsFor(workspace.customerAId),
      workspace.organizationId,
      workspace.waitingTicketId,
      replyInput({ idempotencyKey, body: "A different body" }),
    );

    expect(replay.message).toEqual(first.message);
    expect(replay.reopened).toBe(false);
    expect(await messageCount(workspace.waitingTicketId)).toBe(1);
    expect(await auditRowsFor(workspace.waitingTicketId)).toHaveLength(1);

    const state = await ticketState(workspace.waitingTicketId);
    expect(state.status).toBe("open");
    expect(state.version).toBe(2);
  });

  it("replays a key after the ticket closes, proving replay before the closed guard", async () => {
    const workspace = await seedWorkspace();
    const idempotencyKey = run.uuid();

    const first = await createReply(
      claimsFor(workspace.customerAId),
      workspace.organizationId,
      workspace.waitingTicketId,
      replyInput({ idempotencyKey, body: "Replay me" }),
    );
    await postgres.query(
      "update public.tickets set status = 'closed' where id = $1",
      [workspace.waitingTicketId],
    );

    const replay = await createReply(
      claimsFor(workspace.customerAId),
      workspace.organizationId,
      workspace.waitingTicketId,
      replyInput({ idempotencyKey, body: "Replay me" }),
    );

    expect(replay.message).toEqual(first.message);
    expect(await messageCount(workspace.waitingTicketId)).toBe(1);
    expect(await auditRowsFor(workspace.waitingTicketId)).toHaveLength(1);
    expect((await ticketState(workspace.waitingTicketId)).status).toBe(
      "closed",
    );
  });

  it("replays a retried send after a lost response without duplicating row, audit or status", async () => {
    const workspace = await seedWorkspace();
    const idempotencyKey = run.uuid();

    // The first send commits, but the client never receives the response.
    await createReply(
      claimsFor(workspace.customerAId),
      workspace.organizationId,
      workspace.waitingTicketId,
      replyInput({ idempotencyKey, body: "Lost response" }),
    );
    const afterFirst = {
      messageCount: await messageCount(workspace.waitingTicketId),
      auditCount: (await auditRowsFor(workspace.waitingTicketId)).length,
      ticket: await ticketState(workspace.waitingTicketId),
    };
    expect(afterFirst.messageCount).toBe(1);

    const retry = await createReply(
      claimsFor(workspace.customerAId),
      workspace.organizationId,
      workspace.waitingTicketId,
      replyInput({ idempotencyKey, body: "Lost response" }),
    );

    expect(retry.message.body).toBe("Lost response");
    expect(retry.reopened).toBe(false);
    expect(await messageCount(workspace.waitingTicketId)).toBe(
      afterFirst.messageCount,
    );
    expect(await auditRowsFor(workspace.waitingTicketId)).toHaveLength(
      afterFirst.auditCount,
    );
    expect(await ticketState(workspace.waitingTicketId)).toEqual(
      afterFirst.ticket,
    );
  });

  it("reads the thread in created_at, id order with seeded ties", async () => {
    const workspace = await seedWorkspace();
    const tieEarly = run.uuid();
    const tieLate = run.uuid();
    run.track("messages", tieEarly);
    run.track("messages", tieLate);
    await postgres.query(
      `insert into public.messages
         (id, organization_id, ticket_id, author_user_id, visibility, body, created_at)
       values
         ($1, $2, $3, $4, 'public', 'Tie A', '2026-12-03T10:00:00Z'),
         ($5, $2, $3, $4, 'public', 'Tie B', '2026-12-03T10:00:00Z')`,
      [
        tieEarly,
        workspace.organizationId,
        workspace.openTicketId,
        workspace.customerAId,
        tieLate,
      ],
    );

    await createReply(
      claimsFor(workspace.customerAId),
      workspace.organizationId,
      workspace.openTicketId,
      replyInput({ body: "Latest reply" }),
    );

    const thread = (
      await listThreadMessages(
        claimsFor(workspace.ownerId),
        workspace.organizationId,
        workspace.openTicketId,
      )
    ).messages;

    const [firstTie, secondTie] = [tieEarly, tieLate].sort();
    const bodyFor = (id: string) => (id === tieEarly ? "Tie A" : "Tie B");
    expect(
      thread.map((message) => ({ id: message.id, body: message.body })),
    ).toEqual([
      { id: firstTie, body: bodyFor(firstTie) },
      { id: secondTie, body: bodyFor(secondTie) },
      { id: expect.any(String), body: "Latest reply" },
    ]);
  });
});

describe("createReply rate limit", () => {
  it("allows 30 mixed messages, rejects the 31st and still replays an earlier key", async () => {
    const workspace = await seedWorkspace();
    const keys = Array.from({ length: 30 }, () => run.uuid());
    const created: string[] = [];

    for (const [index, idempotencyKey] of keys.entries()) {
      const result = await createReply(
        claimsFor(workspace.ownerId),
        workspace.organizationId,
        workspace.openTicketId,
        replyInput({
          idempotencyKey,
          visibility: index % 2 === 0 ? "public" : "internal",
          body: `Message ${index + 1}`,
        }),
      );
      created.push(result.message.id);
    }

    expect(await messageCount(workspace.openTicketId)).toBe(30);

    const error = await createReply(
      claimsFor(workspace.ownerId),
      workspace.organizationId,
      workspace.openTicketId,
      replyInput({ body: "Message 31" }),
    ).catch((caught: unknown) => caught);

    expect(error).toBeInstanceOf(RateLimitError);
    if (!(error instanceof RateLimitError)) {
      throw new Error("expected a rate-limit rejection");
    }
    expect(error.retryAfterSeconds).toBeGreaterThan(0);
    expect(error.retryAfterSeconds).toBeLessThanOrEqual(3600);
    expect(await messageCount(workspace.openTicketId)).toBe(30);

    const replay = await createReply(
      claimsFor(workspace.ownerId),
      workspace.organizationId,
      workspace.openTicketId,
      replyInput({ idempotencyKey: keys[0], body: "Replayed" }),
    );

    expect(replay.message.id).toBe(created[0]);
    expect(replay.message.body).toBe("Message 1");
    expect(await messageCount(workspace.openTicketId)).toBe(30);
  });
});

describe("createReply concurrency and atomicity", () => {
  it("rejects a reply that loses the race with a close", async () => {
    const workspace = await seedWorkspace();
    const lock = new pg.Client({ connectionString: directDatabaseUrl });
    await lock.connect();

    try {
      await lock.query("begin");
      await lock.query(
        "select 1 from public.tickets where id = $1 for update",
        [workspace.openTicketId],
      );

      let settled = false;
      const reply = createReply(
        claimsFor(workspace.customerAId),
        workspace.organizationId,
        workspace.openTicketId,
        replyInput({ body: "Racing reply" }),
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

      await lock.query(
        "update public.tickets set status = 'closed' where id = $1",
        [workspace.openTicketId],
      );
      await lock.query("commit");

      const result = await reply;
      expect(result.status).toBe("rejected");
      if (result.status === "rejected") {
        expect(result.error).toBeInstanceOf(ConflictError);
      }
      expect(await messageCount(workspace.openTicketId)).toBe(0);
      expect((await ticketState(workspace.openTicketId)).status).toBe("closed");
    } finally {
      await lock.end();
    }
  });

  it("rolls the message, status, version and audit back when the audit insert fails", async () => {
    const workspace = await seedWorkspace();
    const dialect = new PgDialect();
    let auditAttempted = false;

    const attempt = withUserTransaction(
      claimsFor(workspace.customerAId),
      async (tx) => {
        const proxy = new Proxy(tx, {
          get(target, property, receiver) {
            if (property === "execute") {
              return (query: unknown, ...args: unknown[]) => {
                const text =
                  query instanceof SQL
                    ? dialect.sqlToQuery(query).sql
                    : String(query);
                if (text.includes("insert into public.audit_events")) {
                  auditAttempted = true;
                  return Promise.reject(new Error("forced audit failure"));
                }
                return (
                  target.execute as unknown as (
                    ...callArgs: unknown[]
                  ) => Promise<unknown>
                )(query, ...args);
              };
            }
            const value = Reflect.get(target, property, receiver);
            return typeof value === "function" ? value.bind(target) : value;
          },
        }) as DbTransaction;

        return insertReply(proxy, {
          organizationId: workspace.organizationId,
          ticketId: workspace.waitingTicketId,
          input: replyInput({ body: "Atomic reply" }),
        });
      },
    );

    await expect(attempt).rejects.toThrow("forced audit failure");
    expect(auditAttempted).toBe(true);

    expect(await messageCount(workspace.waitingTicketId)).toBe(0);
    const state = await ticketState(workspace.waitingTicketId);
    expect(state.status).toBe("waiting_for_customer");
    expect(state.version).toBe(1);
    expect(state.resolved_at).toBeNull();
    expect(new Date(state.updated_at).toISOString()).toBe(SEEDED_UPDATED_AT);
    expect(await auditRowsFor(workspace.waitingTicketId)).toHaveLength(0);
  });
});

describe("insertReply actor profile lock order", () => {
  it("waits on the caller profile row before locking the ticket or rate limit", async () => {
    const workspace = await seedWorkspace();
    const lock = new pg.Client({ connectionString: directDatabaseUrl });
    await lock.connect();
    let settled = false;
    let mutation:
      | Promise<
          | {
              status: "resolved";
              value: Awaited<ReturnType<typeof createReply>>;
            }
          | { status: "rejected"; error: unknown }
        >
      | undefined;

    try {
      await lock.query("begin");
      await lock.query(
        "select id from public.profiles where id = $1 for update",
        [workspace.customerAId],
      );
      mutation = createReply(
        claimsFor(workspace.customerAId),
        workspace.organizationId,
        workspace.openTicketId,
        replyInput({ body: "Profile lock reply" }),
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
      const waiting = await postgres.query<{ query: string }>(
        `select query from pg_stat_activity
          where application_name = $1
            and wait_event_type = 'Lock'
          order by query_start desc
          limit 1`,
        [APP_NAME],
      );
      expect(waiting.rows[0]?.query.toLowerCase()).toContain("public.profiles");
    } finally {
      await lock.query("rollback").catch(() => undefined);
      await lock.end();
    }

    const outcome = await mutation!;
    expect(outcome.status).toBe("resolved");
    expect(await messageCount(workspace.openTicketId)).toBe(1);
  });
});
