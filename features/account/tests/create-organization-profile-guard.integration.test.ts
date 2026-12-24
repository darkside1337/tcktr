import { randomUUID } from "node:crypto";
import { sql } from "drizzle-orm";
import pg from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { getPool } from "@/lib/db/client";
import { withUserTransaction } from "@/lib/db/with-user-transaction";
import { claimsFor, failureOf, sqlState } from "@/tests/support/attachments";

const directDatabaseUrl = process.env.DIRECT_DATABASE_URL;

if (!directDatabaseUrl) {
  throw new Error(
    "integration tests need DIRECT_DATABASE_URL; run `pnpm db:start && pnpm db:reset && pnpm db:env`",
  );
}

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

async function createOrganizationAs(
  userId: string,
  name = "Acme",
  slug = `acme-${randomUUID().slice(0, 8)}`,
): Promise<unknown> {
  return failureOf(
    withUserTransaction(claimsFor(userId), async (tx) => {
      await tx.execute(
        sql`select private.create_organization(${name}::text, ${slug}::text) as id`,
      );
    }),
  );
}

beforeAll(async () => {
  postgres = new pg.Client({ connectionString: directDatabaseUrl });
  await postgres.connect();
});

afterAll(async () => {
  await postgres?.end();
  await getPool().end();
});

describe("private.create_organization profile guard", () => {
  it("rejects a missing profile with profile_not_found instead of a raw FK error", async () => {
    const missingProfileUserId = randomUUID();

    const error = await createOrganizationAs(missingProfileUserId);

    expect(sqlState(error)).toBe("P0002");
    expect(textOf(error)).toContain("profile_not_found");
  });
});
