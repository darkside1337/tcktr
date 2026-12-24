import { createHash } from "node:crypto";
import { sql } from "drizzle-orm";
import pg from "pg";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { getPool } from "@/lib/db/client";
import { withUserTransaction } from "@/lib/db/with-user-transaction";
import { createIntegrationRun } from "@/tests/support/integration-run";
import {
  notificationCursorSchema,
  notificationIdSchema,
} from "@/features/notifications/schemas";

// Ponytail audit finding 3: fan-out mints md5(...)::uuid, but the browser-safe
// schemas require an RFC 9562 version/variant, so most real rows fail to parse.

const directDatabaseUrl = process.env.DIRECT_DATABASE_URL;

if (!directDatabaseUrl) {
  throw new Error(
    "integration tests need DIRECT_DATABASE_URL; run `pnpm db:start && pnpm db:reset && pnpm db:env`",
  );
}

const mocks = vi.hoisted(() => ({
  requireUser: vi.fn(),
  getVerifiedClaims: vi.fn(),
  revalidatePath: vi.fn(),
}));
vi.mock("next/cache", () => ({ revalidatePath: mocks.revalidatePath }));
vi.mock("@/lib/auth/server", () => ({
  requireUser: mocks.requireUser,
  getVerifiedClaims: mocks.getVerifiedClaims,
}));

import { markNotificationReadAction } from "@/features/notifications/actions";
import { claimsFor } from "@/tests/support/attachments";

const run = createIntegrationRun("notification-id-format");

const ids = {
  organization: run.uuid(),
  admin: run.uuid(),
  assignee: run.uuid(),
  customer: run.uuid(),
  ticket: run.uuid(),
} as const;

const organizationSlug = run.slug("notification-ids");
const KIND = "ticket.assigned";

let postgres: pg.Client;

// The exact expression private.enqueue_notifications uses for the row id.
function fanOutId(eventId: string, recipient: string, kind: string): string {
  const hex = createHash("md5")
    .update(`${eventId}:${recipient}:${kind}`)
    .digest("hex");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

// z.uuid() (Zod 4) requires version [1-8] and variant [89ab].
function isRfc9562Uuid(id: string): boolean {
  return /[1-8]/.test(id[14]) && /[89ab]/.test(id[19]);
}

// Deterministic search for an event id whose fan-out id is rejected by the
// version/variant rule; most md5 outputs are.
function eventIdWithNonRfcId(recipient: string, kind: string): string {
  for (let index = 0; index < 1000; index += 1) {
    const candidate = `00000000-0000-4000-8000-${index
      .toString(16)
      .padStart(12, "0")}`;
    if (!isRfc9562Uuid(fanOutId(candidate, recipient, kind))) {
      return candidate;
    }
  }
  throw new Error("no non-RFC md5 id found");
}

// The recipient is random per run, so the event id is derived from it: the
// minted notification id is guaranteed to fail the version/variant rule.
const auditEventId = eventIdWithNonRfcId(ids.assignee, KIND);

beforeAll(async () => {
  postgres = new pg.Client({ connectionString: directDatabaseUrl });
  await postgres.connect();

  run.trackOrganization(ids.organization);
  for (const id of [ids.admin, ids.assignee, ids.customer]) {
    run.trackProfile(id);
  }
  run.track("organization_slugs", organizationSlug);
  run.track("tickets", ids.ticket);
  run.track("audit_events", auditEventId);

  await postgres.query(
    `insert into public.profiles (id, display_name) values
       ($1, 'Fan-out Admin'), ($2, 'Fan-out Assignee'), ($3, 'Fan-out Customer')`,
    [ids.admin, ids.assignee, ids.customer],
  );
  await postgres.query(
    "insert into public.organizations (id, name, slug) values ($1, $2, $3)",
    [ids.organization, "Notification ids", organizationSlug],
  );
  await postgres.query(
    "insert into public.organization_slugs (slug, organization_id) values ($1, $2)",
    [organizationSlug, ids.organization],
  );
  await postgres.query(
    `insert into public.memberships (organization_id, user_id, role, status) values
       ($1, $2, 'admin', 'active'),
       ($1, $3, 'agent', 'active'),
       ($1, $4, 'customer', 'active')`,
    [ids.organization, ids.admin, ids.assignee, ids.customer],
  );
  await postgres.query(
    `insert into public.tickets
       (id, organization_id, number, customer_user_id, assignee_user_id, subject, status)
     values ($1, $2, 1, $3, $4, 'Notification id ticket', 'open')`,
    [ids.ticket, ids.organization, ids.customer, ids.assignee],
  );
  // The fan-out validates that the event is a same-ticket audit event of the
  // requested kind; its id is chosen so the minted notification id is non-RFC.
  await postgres.query(
    `insert into public.audit_events
       (id, organization_id, ticket_id, actor_user_id, actor_type, entity_type,
        entity_id, event_type, payload)
     values ($1, $2, $3, $4, 'user', 'ticket', $3, $5, '{}'::jsonb)`,
    [auditEventId, ids.organization, ids.ticket, ids.admin, KIND],
  );
});

afterAll(async () => {
  await run.cleanup({ db: postgres });
  await postgres?.end();
  await getPool().end();
});

describe("fan-out notification ids", () => {
  it("a real md5 row id is accepted by the schemas and mark-one action", async () => {
    const expectedId = fanOutId(auditEventId, ids.assignee, KIND);
    expect(isRfc9562Uuid(expectedId)).toBe(false);

    const inserted = await withUserTransaction(
      claimsFor(ids.admin),
      async (tx) => {
        const rows = await tx.execute<{ inserted: number }>(
          sql`select private.enqueue_notifications(
              ${ids.ticket}::uuid, ${KIND}::text, ${auditEventId}::uuid
            ) as inserted`,
          "objects",
        );
        return rows[0]?.inserted ?? 0;
      },
    );
    expect(inserted).toBe(1);

    const result = await postgres.query<{ id: string; created_at: Date }>(
      `select id, created_at from public.notifications
        where ticket_id = $1 and recipient_user_id = $2`,
      [ids.ticket, ids.assignee],
    );
    expect(result.rows).toHaveLength(1);
    const notification = result.rows[0];
    expect(notification.id).toBe(expectedId);

    // Soft so one run reports both parsers rejecting the same real row.
    expect
      .soft(notificationIdSchema.safeParse(notification.id).success)
      .toBe(true);
    expect
      .soft(
        notificationCursorSchema.safeParse({
          createdAt: notification.created_at.toISOString(),
          id: notification.id,
        }).success,
      )
      .toBe(true);

    mocks.requireUser.mockResolvedValue({
      id: ids.assignee,
      email: "fan-out-assignee@example.test",
    });
    mocks.getVerifiedClaims.mockResolvedValue(claimsFor(ids.assignee));

    expect(await markNotificationReadAction(notification.id)).toEqual({
      status: "ok",
      changed: true,
    });
    const updated = await postgres.query<{ read_at: Date | null }>(
      "select read_at from public.notifications where id = $1",
      [notification.id],
    );
    expect(updated.rows[0]?.read_at).toBeInstanceOf(Date);
    // ADR-0026: the bell reconciles from its own RLS re-query, so a read mark
    // does not purge the layout through revalidatePath.
    expect(mocks.revalidatePath).not.toHaveBeenCalled();

    expect(await markNotificationReadAction(notification.id)).toEqual({
      status: "ok",
      changed: false,
    });
    expect(mocks.revalidatePath).not.toHaveBeenCalled();
  });
});

describe("markAllNotificationsRead count query", () => {
  it("returns the count from the update without materialising every id", async () => {
    const execute = vi.fn().mockResolvedValue([{ count: 3 }]);
    mocks.getVerifiedClaims.mockResolvedValue(claimsFor(ids.assignee));

    vi.resetModules();
    vi.doMock("@/lib/db/with-user-transaction", () => ({
      withUserTransaction: async (
        _claims: unknown,
        fn: (tx: { execute: typeof execute }) => Promise<unknown>,
      ) => fn({ execute }),
    }));

    try {
      const { markAllNotificationsRead } =
        await import("@/features/notifications/mutations");
      expect(await markAllNotificationsRead(ids.organization)).toBe(3);
      expect(execute).toHaveBeenCalledTimes(1);

      execute.mockResolvedValueOnce([]);
      expect(await markAllNotificationsRead(ids.organization)).toBe(0);
    } finally {
      vi.doUnmock("@/lib/db/with-user-transaction");
      vi.resetModules();
    }
  });
});
