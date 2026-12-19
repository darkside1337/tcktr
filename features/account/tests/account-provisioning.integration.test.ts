import pg from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { getPool } from "../../../lib/db/client";
import type { VerifiedClaims } from "../../../lib/db/with-user-transaction";
import {
  ensureProfile,
  type ProfileUser,
} from "../../../lib/auth/ensure-profile";
import { ProfileDeletedError } from "../../../lib/observability/errors";
import { createIntegrationRun } from "../../../tests/support/integration-run";
import { requiredEnv } from "../../../tests/support/env";
import { getAccountOverviewForClaims } from "../queries";

const directDatabaseUrl = requiredEnv("DIRECT_DATABASE_URL");
const run = createIntegrationRun("account-provisioning");

let postgres: pg.Client;

function claimsFor(sub: string): VerifiedClaims {
  return { sub, claims: { sub, role: "authenticated" } };
}

function userFor(id: string, displayName: string): ProfileUser {
  return {
    id,
    email: `${id}@example.test`,
    user_metadata: { full_name: displayName },
  };
}

beforeAll(async () => {
  postgres = new pg.Client({ connectionString: directDatabaseUrl });
  await postgres.connect();
});

afterAll(async () => {
  await run.cleanup({ db: postgres });
  await postgres?.end();
  await getPool().end();
});

describe("account page provisioning", () => {
  it("creates a missing profile so the account overview can render it", async () => {
    const id = run.uuid();
    run.trackProfile(id);

    expect(await getAccountOverviewForClaims(claimsFor(id))).toBeNull();

    await ensureProfile(userFor(id, "Provisioned User"));

    expect(await getAccountOverviewForClaims(claimsFor(id))).toMatchObject({
      profileId: id,
      displayName: "Provisioned User",
      isDeleted: false,
    });
  });

  it("keeps a deleted profile in the recovery overview without reviving it", async () => {
    const id = run.uuid();
    run.trackProfile(id);
    await postgres.query(
      "insert into public.profiles (id, display_name, is_deleted) values ($1, 'Deleted User', true)",
      [id],
    );

    await expect(
      ensureProfile(userFor(id, "Deleted User")),
    ).rejects.toBeInstanceOf(ProfileDeletedError);

    expect(await getAccountOverviewForClaims(claimsFor(id))).toMatchObject({
      profileId: id,
      displayName: "Deleted User",
      isDeleted: true,
    });
    const row = await postgres.query<{
      display_name: string;
      is_deleted: boolean;
    }>("select display_name, is_deleted from public.profiles where id = $1", [
      id,
    ]);
    expect(row.rows[0]).toEqual({
      display_name: "Deleted User",
      is_deleted: true,
    });
  });
});
