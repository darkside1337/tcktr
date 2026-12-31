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
import { createIntegrationRun } from "@/tests/support/integration-run";
import { requiredEnv } from "@/tests/support/env";

const probe = vi.hoisted(() => ({
  events: [] as string[],
  createCalls: 0,
  failOnCreateCall: 0,
  createdIds: [] as string[],
}));

vi.mock("@/features/demo/server/auth-users", async (importOriginal) => {
  const actual =
    await importOriginal<typeof import("@/features/demo/server/auth-users")>();
  return {
    ...actual,
    createDemoAuthUser: async (
      input: Parameters<typeof actual.createDemoAuthUser>[0],
    ) => {
      probe.createCalls += 1;
      const call = probe.createCalls;
      probe.events.push(`create_start:${call}:${input.persona}`);
      if (probe.failOnCreateCall === call) {
        probe.events.push(`create_fail:${call}:${input.persona}`);
        throw new Error("simulated auth create failure");
      }
      const user = await actual.createDemoAuthUser(input);
      probe.createdIds.push(user.id);
      probe.events.push(`created:${call}:${input.persona}:${user.id}`);
      return user;
    },
  };
});

vi.mock("@/features/demo/server/assignments", async (importOriginal) => {
  const actual =
    await importOriginal<typeof import("@/features/demo/server/assignments")>();
  return {
    ...actual,
    registerDemoPersonaIdentity: async (
      input: Parameters<typeof actual.registerDemoPersonaIdentity>[0],
    ) => {
      probe.events.push(`register_start:${input.persona}:${input.userId}`);
      const result = await actual.registerDemoPersonaIdentity(input);
      probe.events.push(`register_done:${input.persona}:${input.userId}`);
      return result;
    },
  };
});

import { startDemoAssignment } from "@/features/demo/server/service";
import { purgeDemoAssignment } from "@/features/demo/server/purge";
import {
  baselineAssignmentIds,
  countDemoAuthUsers,
  purgeAndDeleteNewAssignments,
} from "./service-helpers";

const run = createIntegrationRun("demo-provisioning-order");
let postgres: pg.Client;
let baseline: Set<string>;

beforeAll(async () => {
  postgres = new pg.Client({
    connectionString: requiredEnv("DIRECT_DATABASE_URL"),
  });
  await postgres.connect();
  baseline = await baselineAssignmentIds(postgres);
});

afterEach(async () => {
  probe.events = [];
  probe.createCalls = 0;
  probe.failOnCreateCall = 0;
  probe.createdIds = [];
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
    await run.cleanup({ db: postgres });
    await postgres?.end();
  }
});

describe("D11 immediate Auth ID registration during real provisioning", () => {
  it("records each created Auth user in the registry before creating the next one", async () => {
    const started = await startDemoAssignment({ ip: "203.0.113.90" });
    expect(started.status).toBe("started");
    if (started.status !== "started") return;

    expect(probe.events).toHaveLength(12);
    const personas = ["customer", "agent", "owner"] as const;
    for (let index = 0; index < personas.length; index += 1) {
      const persona = personas[index]!;
      const call = index + 1;
      const userId = probe.createdIds[index]!;
      const createStart = probe.events.indexOf(
        `create_start:${call}:${persona}`,
      );
      const created = probe.events.indexOf(
        `created:${call}:${persona}:${userId}`,
      );
      const registerStart = probe.events.indexOf(
        `register_start:${persona}:${userId}`,
      );
      const registerDone = probe.events.indexOf(
        `register_done:${persona}:${userId}`,
      );
      expect(createStart).toBeGreaterThanOrEqual(0);
      expect(created).toBeGreaterThan(createStart);
      expect(registerStart).toBeGreaterThan(created);
      expect(registerDone).toBeGreaterThan(registerStart);
      if (index < personas.length - 1) {
        const nextCall = call + 1;
        const nextPersona = personas[index + 1]!;
        const nextCreateStart = probe.events.indexOf(
          `create_start:${nextCall}:${nextPersona}`,
        );
        expect(registerDone).toBeLessThan(nextCreateStart);
      }
    }

    const row = await postgres.query<{
      state: string;
      customer_user_id: string;
      agent_user_id: string;
      owner_user_id: string;
    }>(
      `select state, customer_user_id, agent_user_id, owner_user_id
         from private.demo_assignments where id = $1`,
      [started.assignment.assignmentId],
    );
    expect(row.rows[0]).toEqual({
      state: "active",
      customer_user_id: probe.createdIds[0],
      agent_user_id: probe.createdIds[1],
      owner_user_id: probe.createdIds[2],
    });
  });

  it("records created IDs before a later create failure and compensates safely", async () => {
    probe.failOnCreateCall = 3;
    await expect(startDemoAssignment({ ip: "203.0.113.91" })).rejects.toThrow(
      "simulated auth create failure",
    );

    const created = await postgres.query<{ id: string; state: string }>(
      "select id, state from private.demo_assignments where not (id = any($1::uuid[]))",
      [[...baseline]],
    );
    expect(created.rows).toHaveLength(1);
    const assignmentId = created.rows[0]!.id;
    expect(created.rows[0]?.state).toBe("purged");

    const firstRegisterDone = probe.events.indexOf(
      `register_done:customer:${probe.createdIds[0]}`,
    );
    const secondRegisterDone = probe.events.indexOf(
      `register_done:agent:${probe.createdIds[1]}`,
    );
    const thirdCreateStart = probe.events.indexOf("create_start:3:owner");
    const thirdCreateFail = probe.events.indexOf("create_fail:3:owner");
    expect(firstRegisterDone).toBeGreaterThanOrEqual(0);
    expect(secondRegisterDone).toBeGreaterThan(firstRegisterDone);
    expect(thirdCreateStart).toBeGreaterThan(secondRegisterDone);
    expect(thirdCreateFail).toBeGreaterThan(thirdCreateStart);
    expect(await countDemoAuthUsers(postgres, assignmentId)).toBe(0);
  });
});
