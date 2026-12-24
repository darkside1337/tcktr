import { randomUUID } from "node:crypto";
import { sql } from "drizzle-orm";
import pg from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { getPool } from "@/lib/db/client";
import { withUserTransaction } from "@/lib/db/with-user-transaction";
import { claimsFor, failureOf, sqlState } from "@/tests/support/attachments";
import { createIntegrationRun } from "@/tests/support/integration-run";

const directDatabaseUrl = process.env.DIRECT_DATABASE_URL;

if (!directDatabaseUrl) {
  throw new Error(
    "integration tests need DIRECT_DATABASE_URL; run `pnpm db:start && pnpm db:reset && pnpm db:env`",
  );
}

const run = createIntegrationRun("enqueue-oracle");

const ids = {
  ownerA: run.uuid(),
  customerA: run.uuid(),
  outsider: run.uuid(),
  orgA: run.uuid(),
  ticketA: run.uuid(),
} as const;

for (const profileId of [ids.ownerA, ids.customerA, ids.outsider]) {
  run.trackProfile(profileId);
}
run.trackOrganization(ids.orgA);
run.track("tickets", ids.ticketA);

let postgres: pg.Client;

function textOf(error: unknown): string {
  const parts: string[] = [];
  let current: unknown = error;
  for (let depth = 0; depth < 8 && current; depth += 1) {
    if (typeof current === "object" && current !== null) {
      const message = (current as { message?: unknown }).message;
      if (typeof message === "string") parts.push(message);
      current = (current as { cause?: unknown }).cause;
    } else {
      parts.push(String(current));
      break;
    }
  }
  return parts.join("\n");
}

function pgMessage(error: unknown): string {
  let current: unknown = error;
  for (let depth = 0; depth < 8 && current; depth += 1) {
    if (typeof current === "object" && current !== null) {
      const pgError = current as {
        code?: unknown;
        message?: unknown;
        cause?: unknown;
      };
      if (
        typeof pgError.code === "string" &&
        typeof pgError.message === "string"
      ) {
        return pgError.message;
      }
      current = pgError.cause;
    } else {
      break;
    }
  }
  return textOf(error);
}

async function enqueueAs(userId: string, ticketId: string): Promise<unknown> {
  return failureOf(
    withUserTransaction(claimsFor(userId), async (tx) => {
      await tx.execute(
        sql`select private.enqueue_notifications(
              ${ticketId}::uuid,
              ${"ticket.assigned"}::text,
              ${randomUUID()}::uuid
            ) as inserted`,
      );
    }),
  );
}

beforeAll(async () => {
  postgres = new pg.Client({ connectionString: directDatabaseUrl });
  await postgres.connect();

  for (const profileId of [ids.ownerA, ids.customerA, ids.outsider]) {
    await postgres.query(
      "insert into public.profiles (id, display_name) values ($1, $2)",
      [profileId, `Profile ${profileId.slice(0, 8)}`],
    );
  }

  await postgres.query(
    "insert into public.organizations (id, name, slug) values ($1, $2, $3)",
    [ids.orgA, "Enqueue oracle org", run.slug("enqueue-oracle")],
  );

  await postgres.query(
    `insert into public.memberships (id, organization_id, user_id, role, status)
     values ($1, $2, $3, 'owner', 'active'),
            ($4, $2, $5, 'customer', 'active')`,
    [run.uuid(), ids.orgA, ids.ownerA, run.uuid(), ids.customerA],
  );

  await postgres.query(
    `insert into public.tickets
       (id, organization_id, number, customer_user_id, assignee_user_id, subject, status)
     values ($1, $2, 1, $3, null, 'Oracle ticket', 'open')`,
    [ids.ticketA, ids.orgA, ids.customerA],
  );
});

afterAll(async () => {
  try {
    await run.cleanup({ db: postgres });
  } finally {
    await postgres?.end();
    await getPool().end();
  }
});

describe("private.enqueue_notifications no-existence oracle", () => {
  it("returns the same 42501 for a missing ticket and an inaccessible existing ticket", async () => {
    const missing = await enqueueAs(ids.outsider, randomUUID());
    const inaccessible = await enqueueAs(ids.outsider, ids.ticketA);

    expect(sqlState(missing)).toBe("42501");
    expect(sqlState(inaccessible)).toBe("42501");
    expect(pgMessage(missing)).toBe(pgMessage(inaccessible));
    expect(textOf(missing)).toContain(
      "actor may not enqueue notifications for this ticket",
    );
    expect(textOf(missing)).not.toContain("ticket not found");
  });
});
