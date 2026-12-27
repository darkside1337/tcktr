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
      return actual.createDemoAuthUser(input);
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
  };
});

import { startDemoAssignment } from "@/features/demo/server/service";
import { findDemoAuthUsersForAssignment } from "@/features/demo/server/auth-users";
import {
  purgeDemoAssignment,
  runDemoSweep,
} from "@/features/demo/server/purge";
import { requiredEnv } from "@/tests/support/env";
import {
  activeDemoCount,
  baselineAssignmentIds,
  countDemoAuthUsers,
  purgeAndDeleteNewAssignments,
} from "./service-helpers";

let postgres: pg.Client;
let baseline: Set<string>;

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
  await purgeAndDeleteNewAssignments(postgres, baseline, (id, options) =>
    purgeDemoAssignment(id, options),
  );
});

afterAll(async () => {
  try {
    await purgeAndDeleteNewAssignments(postgres, baseline, (id, options) =>
      purgeDemoAssignment(id, options),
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
    expect(await findDemoAuthUsersForAssignment(assignmentId)).toEqual([]);
    expect(await countDemoAuthUsers(postgres, assignmentId)).toBe(0);
    expect(await activeDemoCount(postgres)).toBe(0);
    const newProfiles = await postgres.query<{ total: number }>(
      "select count(*)::int as total from public.profiles where not (id = any($1::uuid[]))",
      [baselineProfileIds],
    );
    expect(newProfiles.rows[0]?.total).toBe(0);
    const sweep = await runDemoSweep({ limit: 25 });
    expect(sweep.failed).toBe(0);
    expect(await findDemoAuthUsersForAssignment(assignmentId)).toEqual([]);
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
    expect(await findDemoAuthUsersForAssignment(assignmentId)).toEqual([]);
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
    expect(row.rows[0]?.customer_user_id).toBeNull();
    expect(row.rows[0]?.purged_at).not.toBeNull();

    const sweep = await runDemoSweep({ limit: 25 });
    expect(sweep.failed).toBe(0);
    expect(await findDemoAuthUsersForAssignment(assignmentId)).toEqual([]);
  });
});
