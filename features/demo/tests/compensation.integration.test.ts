import pg from "pg";
import {
  afterAll,
  afterEach,
  beforeAll,
  describe,
  expect,
  it,
  vi,
} from "vitest";

const mocks = vi.hoisted(() => ({
  failOnCreateCall: 0,
  createCalls: 0,
  failSeed: false,
  failRegisterOnCall: 0,
  registerCalls: 0,
  mutateMarkerOnCreateCall: 0,
}));

vi.mock("@/features/demo/server/auth-users", async (importOriginal) => {
  const actual =
    await importOriginal<typeof import("@/features/demo/server/auth-users")>();
  return {
    ...actual,
    createDemoAuthUser: async (
      input: Parameters<typeof actual.createDemoAuthUser>[0],
    ) => {
      mocks.createCalls += 1;
      if (
        mocks.failOnCreateCall > 0 &&
        mocks.createCalls === mocks.failOnCreateCall
      ) {
        throw new Error("simulated auth create failure");
      }
      const user = await actual.createDemoAuthUser(input);
      if (
        mocks.mutateMarkerOnCreateCall > 0 &&
        mocks.createCalls === mocks.mutateMarkerOnCreateCall
      ) {
        const pg = (await import("pg")).default;
        const client = new pg.Client({
          connectionString: process.env.DIRECT_DATABASE_URL,
        });
        await client.connect();
        try {
          await client.query(
            `update auth.users
                set raw_app_meta_data = jsonb_set(
                      raw_app_meta_data,
                      '{demo_persona}',
                      '"owner"'::jsonb
                    )
              where id = $1`,
            [user.id],
          );
        } finally {
          await client.end();
        }
      }
      return user;
    },
  };
});

vi.mock("@/features/demo/server/assignments", async (importOriginal) => {
  const actual =
    await importOriginal<typeof import("@/features/demo/server/assignments")>();
  return {
    ...actual,
    seedAndActivateDemoAssignment: async (
      input: Parameters<typeof actual.seedAndActivateDemoAssignment>[0],
    ) => {
      if (mocks.failSeed) {
        throw new Error("simulated seed failure");
      }
      return actual.seedAndActivateDemoAssignment(input);
    },
    registerDemoPersonaIdentity: async (
      input: Parameters<typeof actual.registerDemoPersonaIdentity>[0],
    ) => {
      mocks.registerCalls += 1;
      if (
        mocks.failRegisterOnCall > 0 &&
        mocks.registerCalls === mocks.failRegisterOnCall
      ) {
        throw new Error("simulated register failure");
      }
      return actual.registerDemoPersonaIdentity(input);
    },
  };
});

import { startDemoAssignment } from "@/features/demo/server/service";
import {
  purgeDemoAssignment,
  runDemoSweep,
} from "@/features/demo/server/purge";
import { requiredEnv } from "@/tests/support/env";
import { createIntegrationAdminClient } from "@/tests/support/integration-run";
import {
  activeDemoCount,
  baselineAssignmentIds,
  countDemoAuthUsers,
  demoAuthUsersForAssignment,
  purgeAndDeleteNewAssignments,
} from "./service-helpers";

let postgres: pg.Client;
let baseline: Set<string>;
const admin = createIntegrationAdminClient();

async function newAssignments(): Promise<Array<{ id: string; state: string }>> {
  const result = await postgres.query<{ id: string; state: string }>(
    "select id, state from private.demo_assignments where not (id = any($1::uuid[]))",
    [[...baseline]],
  );
  return result.rows;
}

beforeAll(async () => {
  postgres = new pg.Client({
    connectionString: requiredEnv("DIRECT_DATABASE_URL"),
  });
  await postgres.connect();
  baseline = await baselineAssignmentIds(postgres);
});

afterEach(async () => {
  mocks.failOnCreateCall = 0;
  mocks.createCalls = 0;
  mocks.failSeed = false;
  mocks.failRegisterOnCall = 0;
  mocks.registerCalls = 0;
  mocks.mutateMarkerOnCreateCall = 0;
  await purgeAndDeleteNewAssignments(postgres, baseline, (id) =>
    purgeDemoAssignment(id),
  );
});

afterAll(async () => {
  try {
    await purgeAndDeleteNewAssignments(postgres, baseline, (id) =>
      purgeDemoAssignment(id),
    );
  } finally {
    await postgres?.end();
  }
});

describe("demo provisioning failure compensation", () => {
  it("removes the partially created Auth users and leaves the assignment purged when user creation fails", async () => {
    const baselineProfiles = await postgres.query<{ id: string }>(
      "select id from public.profiles",
    );
    const baselineProfileIds = baselineProfiles.rows.map((row) => row.id);
    mocks.failOnCreateCall = 3;
    await expect(startDemoAssignment({ ip: "203.0.113.61" })).rejects.toThrow(
      "simulated auth create failure",
    );

    const created = await newAssignments();
    expect(created).toHaveLength(1);
    expect(created[0]?.state).toBe("purged");
    const assignmentId = created[0]!.id;
    expect(await demoAuthUsersForAssignment(postgres, assignmentId)).toEqual(
      [],
    );
    expect(await countDemoAuthUsers(postgres, assignmentId)).toBe(0);
    expect(await activeDemoCount(postgres)).toBe(0);
    const newProfiles = await postgres.query<{ total: number }>(
      "select count(*)::int as total from public.profiles where not (id = any($1::uuid[]))",
      [baselineProfileIds],
    );
    expect(newProfiles.rows[0]?.total).toBe(0);
    const sweep = await runDemoSweep({ limit: 25 });
    expect(sweep.failed).toBe(0);
    expect(await demoAuthUsersForAssignment(postgres, assignmentId)).toEqual(
      [],
    );
  });

  it("removes all three Auth users and domain rows when seed/activate fails after creation", async () => {
    mocks.failSeed = true;
    await expect(startDemoAssignment({ ip: "203.0.113.62" })).rejects.toThrow(
      "simulated seed failure",
    );

    const created = await newAssignments();
    expect(created).toHaveLength(1);
    expect(created[0]?.state).toBe("purged");
    const assignmentId = created[0]!.id;
    expect(mocks.createCalls).toBe(3);
    expect(await demoAuthUsersForAssignment(postgres, assignmentId)).toEqual(
      [],
    );
    expect(await countDemoAuthUsers(postgres, assignmentId)).toBe(0);
    expect(await activeDemoCount(postgres)).toBe(0);
    const row = await postgres.query<{
      organization_id: string | null;
      customer_user_id: string | null;
      purged_at: Date | null;
    }>(
      `select organization_id, customer_user_id, purged_at
         from private.demo_assignments where id = $1`,
      [assignmentId],
    );
    expect(row.rows[0]?.organization_id).toBeNull();
    // The identity mapping survives purge for revocation checks.
    expect(row.rows[0]?.customer_user_id).not.toBeNull();
    expect(row.rows[0]?.purged_at).not.toBeNull();

    const sweep = await runDemoSweep({ limit: 25 });
    expect(sweep.failed).toBe(0);
    expect(await demoAuthUsersForAssignment(postgres, assignmentId)).toEqual(
      [],
    );
  });

  it("compensates an exact attempt-created orphan only after verifying its admin marker", async () => {
    mocks.failRegisterOnCall = 2;
    await expect(startDemoAssignment({ ip: "203.0.113.63" })).rejects.toThrow(
      "simulated register failure",
    );

    const created = await newAssignments();
    expect(created).toHaveLength(1);
    expect(created[0]?.state).toBe("purged");
    expect(mocks.createCalls).toBe(2);
    expect(await demoAuthUsersForAssignment(postgres, created[0]!.id)).toEqual(
      [],
    );
    expect(await countDemoAuthUsers(postgres, created[0]!.id)).toBe(0);
    expect(await activeDemoCount(postgres)).toBe(0);
  });

  it("leaves identities untouched and blocks the assignment when real Auth ownership cannot be established", async () => {
    mocks.mutateMarkerOnCreateCall = 2;
    await expect(startDemoAssignment({ ip: "203.0.113.64" })).rejects.toThrow(
      "demo_provisioning_compensation_ownership_unverified",
    );

    const created = await newAssignments();
    expect(created).toHaveLength(1);
    const assignmentId = created[0]!.id;
    expect(created[0]?.state).toBe("purging");
    expect(await activeDemoCount(postgres)).toBe(0);
    const users = await demoAuthUsersForAssignment(postgres, assignmentId);
    expect(users).toHaveLength(2);
    const mismatched = users.find((user) =>
      user.email.includes("-agent@demo.invalid"),
    );
    expect(mismatched?.persona).toBe("owner");
    for (const user of users) {
      const live = await admin.auth.admin.getUserById(user.id);
      expect(live.error).toBeNull();
      expect(live.data.user?.id).toBe(user.id);
    }

    // Cleanup blocked fixture explicitly so later tests see a clean slate.
    for (const user of users) {
      await admin.auth.admin.deleteUser(user.id);
    }
    await postgres.query("delete from private.demo_assignments where id = $1", [
      assignmentId,
    ]);
  });
});
