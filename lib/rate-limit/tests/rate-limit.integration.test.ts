import pg from "pg";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { getPool } from "../../../lib/db/client";
import {
  withUserTransaction,
  type VerifiedClaims,
} from "../../../lib/db/with-user-transaction";
import { RateLimitError } from "../../../lib/observability/errors";
import { createIntegrationRun } from "../../../tests/support/integration-run";
import {
  consumeRateLimit,
  formatRetryAfterMinutes,
  type RateLimitPolicy,
} from "../index";

const databaseUrl = process.env.DATABASE_URL;
const directDatabaseUrl = process.env.DIRECT_DATABASE_URL;

if (!databaseUrl || !directDatabaseUrl) {
  throw new Error(
    "integration tests need DATABASE_URL and DIRECT_DATABASE_URL; run `pnpm db:start && pnpm db:reset && pnpm db:env`",
  );
}

const run = createIntegrationRun("rate-limit");

const allowedUser = run.uuid();
const racingUser = run.uuid();
const fixtureUserIds = [allowedUser, racingUser];

for (const id of fixtureUserIds) {
  run.trackUser(id);
}

let postgres: pg.Client;

function claimsFor(sub: string): VerifiedClaims {
  return { sub, claims: { sub, role: "authenticated" } };
}

function postgresCode(error: unknown): string | undefined {
  let current: unknown = error;
  for (let depth = 0; depth < 6 && current; depth += 1) {
    if (typeof current === "object" && current !== null) {
      const record = current as { code?: unknown; cause?: unknown };
      if (typeof record.code === "string") {
        return record.code;
      }
      current = record.cause;
    } else {
      break;
    }
  }
  return undefined;
}

async function setClaims(client: pg.Client, userId: string): Promise<void> {
  await client.query("select set_config('request.jwt.claim.sub', $1, true)", [
    userId,
  ]);
  await client.query("select set_config('request.jwt.claims', $1, true)", [
    JSON.stringify({ sub: userId, role: "authenticated" }),
  ]);
}

async function counterFor(userId: string, bucket: string): Promise<number> {
  const result = await postgres.query<{ count: number }>(
    `select count from private.rate_limit_counters
      where user_id = $1 and bucket = $2`,
    [userId, bucket],
  );
  return result.rows[0]?.count ?? 0;
}

async function consumeOnConnection(
  client: pg.Client,
  userId: string,
  policy: RateLimitPolicy,
): Promise<number> {
  await client.query("begin");
  await client.query("set local role tcktr_app");
  await setClaims(client, userId);
  const result = await client.query<{ retry_after: number }>(
    "select private.consume_rate_limit($1, $2, $3)::integer as retry_after",
    [policy.bucket, policy.limit, policy.windowSeconds],
  );
  await client.query("commit");
  return Number(result.rows[0].retry_after);
}

beforeAll(async () => {
  postgres = new pg.Client({ connectionString: directDatabaseUrl });
  await postgres.connect();
});

beforeEach(async () => {
  await postgres.query(
    "delete from private.rate_limit_counters where user_id = any($1::uuid[])",
    [fixtureUserIds],
  );
});

afterAll(async () => {
  await run.cleanup({ db: postgres });
  await postgres?.end();
  await getPool().end();
});

describe("consumeRateLimit", () => {
  it("allows calls up to the limit and rejects the next with a retry inside the window", async () => {
    const policy: RateLimitPolicy = {
      bucket: `p2-limit-${run.id}-allow`,
      limit: 3,
      windowSeconds: 3600,
    };

    for (let call = 0; call < policy.limit; call += 1) {
      await expect(
        withUserTransaction(claimsFor(allowedUser), (tx) =>
          consumeRateLimit(tx, policy),
        ),
      ).resolves.toBeUndefined();
    }

    const error = await withUserTransaction(claimsFor(allowedUser), (tx) =>
      consumeRateLimit(tx, policy),
    ).catch((caught: unknown) => caught);

    expect(error).toBeInstanceOf(RateLimitError);
    const retryAfterSeconds = (error as RateLimitError).retryAfterSeconds;
    expect(retryAfterSeconds).toBeGreaterThan(0);
    expect(retryAfterSeconds).toBeLessThanOrEqual(policy.windowSeconds);
  });

  it("commits the slot when the surrounding transaction succeeds", async () => {
    const policy: RateLimitPolicy = {
      bucket: `p2-limit-${run.id}-commit`,
      limit: 3,
      windowSeconds: 3600,
    };

    await withUserTransaction(claimsFor(allowedUser), (tx) =>
      consumeRateLimit(tx, policy),
    );

    expect(await counterFor(allowedUser, policy.bucket)).toBe(1);
  });

  it("rolls the slot back when the transaction fails after consuming", async () => {
    const policy: RateLimitPolicy = {
      bucket: `p2-limit-${run.id}-rollback`,
      limit: 1,
      windowSeconds: 3600,
    };
    const failure = new Error("attachment bind failed");

    await expect(
      withUserTransaction(claimsFor(allowedUser), async (tx) => {
        await consumeRateLimit(tx, policy);
        // Any later write failure (attachment bind, version conflict, …)
        // aborts the transaction, so the claimed slot must not persist.
        throw failure;
      }),
    ).rejects.toBe(failure);

    expect(await counterFor(allowedUser, policy.bucket)).toBe(0);

    // The returned slot is usable: the next attempt is not rate limited.
    await expect(
      withUserTransaction(claimsFor(allowedUser), (tx) =>
        consumeRateLimit(tx, policy),
      ),
    ).resolves.toBeUndefined();
    expect(await counterFor(allowedUser, policy.bucket)).toBe(1);
  });

  it("keeps the counter at the limit when the over-limit attempt rolls back", async () => {
    const policy: RateLimitPolicy = {
      bucket: `p2-limit-${run.id}-boundary`,
      limit: 2,
      windowSeconds: 3600,
    };

    for (let call = 0; call < policy.limit; call += 1) {
      await withUserTransaction(claimsFor(allowedUser), (tx) =>
        consumeRateLimit(tx, policy),
      );
    }

    // The definer increments before returning a retry, but the throw aborts
    // the transaction, so the rejected attempt leaves the counter at the limit.
    await expect(
      withUserTransaction(claimsFor(allowedUser), (tx) =>
        consumeRateLimit(tx, policy),
      ),
    ).rejects.toBeInstanceOf(RateLimitError);
    expect(await counterFor(allowedUser, policy.bucket)).toBe(policy.limit);

    await expect(
      withUserTransaction(claimsFor(allowedUser), (tx) =>
        consumeRateLimit(tx, policy),
      ),
    ).rejects.toBeInstanceOf(RateLimitError);
    expect(await counterFor(allowedUser, policy.bucket)).toBe(policy.limit);
  });

  it("lets exactly one of two overlapping connections through at limit 1", async () => {
    const policy: RateLimitPolicy = {
      bucket: `p2-limit-${run.id}-race`,
      limit: 1,
      windowSeconds: 3600,
    };

    const first = new pg.Client({ connectionString: databaseUrl });
    const second = new pg.Client({ connectionString: databaseUrl });
    await first.connect();
    await second.connect();

    try {
      const [firstRetry, secondRetry] = await Promise.all([
        consumeOnConnection(first, racingUser, policy),
        consumeOnConnection(second, racingUser, policy),
      ]);

      const ordered = [firstRetry, secondRetry].sort(
        (left, right) => left - right,
      );
      expect(ordered[0]).toBe(0);
      expect(ordered[1]).toBeGreaterThan(0);
      expect(ordered[1]).toBeLessThanOrEqual(policy.windowSeconds);

      const counter = await postgres.query<{ count: number }>(
        `select count from private.rate_limit_counters
          where user_id = $1 and bucket = $2`,
        [racingUser, policy.bucket],
      );
      expect(counter.rows[0].count).toBe(2);
    } finally {
      await first.end();
      await second.end();
    }
  });

  it("rejects an unauthenticated caller with 28000 before writing", async () => {
    const policy: RateLimitPolicy = {
      bucket: `p2-limit-${run.id}-anonymous`,
      limit: 1,
      windowSeconds: 3600,
    };

    const error = await withUserTransaction(null, (tx) =>
      consumeRateLimit(tx, policy),
    ).catch((caught: unknown) => caught);

    expect(postgresCode(error)).toBe("28000");
  });

  it("rejects a direct tcktr_login call with 42501", async () => {
    const client = new pg.Client({ connectionString: databaseUrl });
    await client.connect();

    try {
      await expect(
        client.query("select private.consume_rate_limit($1, $2, $3)", [
          `p2-limit-${run.id}-login`,
          1,
          3600,
        ]),
      ).rejects.toMatchObject({ code: "42501" });
    } finally {
      await client.end();
    }
  });
});

describe("formatRetryAfterMinutes", () => {
  it("rounds up to whole minutes and never below one", () => {
    expect(formatRetryAfterMinutes(60)).toBe("1 minute");
    expect(formatRetryAfterMinutes(61)).toBe("2 minutes");
    expect(formatRetryAfterMinutes(3600)).toBe("60 minutes");
    expect(formatRetryAfterMinutes(0)).toBe("1 minute");
    expect(formatRetryAfterMinutes(-5)).toBe("1 minute");
  });
});
