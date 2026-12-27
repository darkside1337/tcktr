import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  createClient: vi.fn(),
}));

vi.mock("@supabase/supabase-js", () => ({
  createClient: mocks.createClient,
}));

import { createCronMeter } from "@/lib/cron/meter";
import { findDemoAuthUsersForAssignment } from "@/features/demo/server/auth-users";

function fullPage() {
  return Array.from({ length: 1000 }, (_, index) => ({
    id: `user-${index}`,
    email: `other-${index}@example.com`,
  }));
}

let listUsers: ReturnType<typeof vi.fn>;

beforeEach(() => {
  vi.clearAllMocks();
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "http://127.0.0.1:54321");
  vi.stubEnv("SUPABASE_SECRET_KEY", "test-secret-key");
  listUsers = vi.fn();
  mocks.createClient.mockReturnValue({
    auth: { admin: { listUsers } },
  });
});

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("findDemoAuthUsersForAssignment bounded pagination", () => {
  it("meters each listUsers page and aborts before exceeding the budget", async () => {
    listUsers.mockResolvedValue({ data: { users: fullPage() }, error: null });
    const meter = createCronMeter({
      job: "demo",
      now: () => 0,
      deadlineAt: 100,
      maxExternalCalls: 2,
      maxItems: 10,
    });

    await expect(
      findDemoAuthUsersForAssignment("assignment", { meter }),
    ).rejects.toMatchObject({
      name: "CronBudgetExceededError",
      reason: "external_calls",
    });
    expect(listUsers).toHaveBeenCalledTimes(2);
    expect(listUsers).toHaveBeenNthCalledWith(1, { page: 1, perPage: 1000 });
    expect(listUsers).toHaveBeenNthCalledWith(2, { page: 2, perPage: 1000 });
    expect(meter.snapshot().budget.externalCalls).toBe(2);
  });

  it("aborts pagination when the meter deadline expires between pages", async () => {
    let time = 0;
    listUsers.mockImplementation(async ({ page }: { page: number }) => {
      const users = fullPage();
      if (page === 1) time = 50;
      return { data: { users }, error: null };
    });
    const meter = createCronMeter({
      job: "demo",
      now: () => time,
      deadlineAt: 10,
      maxExternalCalls: 10,
      maxItems: 10,
    });

    await expect(
      findDemoAuthUsersForAssignment("assignment", { meter }),
    ).rejects.toMatchObject({
      name: "CronBudgetExceededError",
      reason: "deadline",
    });
    expect(listUsers).toHaveBeenCalledTimes(1);
  });

  it("aborts pagination on a deadline without a meter", async () => {
    let time = 0;
    listUsers.mockImplementation(async ({ page }: { page: number }) => {
      const users = fullPage();
      if (page === 1) time = 50;
      return { data: { users }, error: null };
    });

    await expect(
      findDemoAuthUsersForAssignment("assignment", {
        deadlineAt: 10,
        now: () => time,
      }),
    ).rejects.toMatchObject({
      name: "CronBudgetExceededError",
      reason: "deadline",
    });
    expect(listUsers).toHaveBeenCalledTimes(1);
  });

  it("returns matching users and stops at the first short page", async () => {
    listUsers.mockResolvedValue({
      data: {
        users: [
          {
            id: "u1",
            email: "demo-assignment-customer@demo.invalid",
          },
          { id: "u2", email: "someone@example.com" },
        ],
      },
      error: null,
    });

    await expect(findDemoAuthUsersForAssignment("assignment")).resolves.toEqual(
      [{ id: "u1", email: "demo-assignment-customer@demo.invalid" }],
    );
    expect(listUsers).toHaveBeenCalledTimes(1);
  });
});
