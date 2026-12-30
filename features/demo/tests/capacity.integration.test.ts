import { createHash } from "node:crypto";
import pg from "pg";
import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
import { POST as startRoute } from "@/app/demo/api/start/route";
import { POST as resetRoute } from "@/app/demo/api/reset/route";
import { POST as switchRoute } from "@/app/demo/api/switch/route";
import { DEMO_ASSIGNMENT_COOKIE } from "@/features/demo/server/cookies";
import { hashDemoIp, hashDemoToken } from "@/features/demo/server/request";
import { purgeDemoAssignment } from "@/features/demo/server/purge";
import { requiredEnv } from "@/tests/support/env";
import {
  activeDemoCount,
  assignmentByTokenHash,
  baselineAssignmentIds,
  countDemoAssignmentsOutsideBaseline,
  countDemoAuthUsers,
  jarFromResponse,
  postRequest,
  purgeAndDeleteNewAssignments,
  type DemoJar,
} from "./service-helpers";

let postgres: pg.Client;
let baseline: Set<string>;
const originalDemoEnabled = process.env.DEMO_ENABLED;

async function start(
  ip: string,
): Promise<{ jar: DemoJar; token: string; response: Response }> {
  const response = await startRoute(
    postRequest("/demo/api/start", { headers: { "x-forwarded-for": ip } }),
  );
  const jar = jarFromResponse(response);
  return { response, jar, token: jar.get(DEMO_ASSIGNMENT_COOKIE) ?? "" };
}

async function exit(jar: DemoJar): Promise<void> {
  const { POST: exitRoute } = await import("@/app/demo/api/exit/route");
  await exitRoute(postRequest("/demo/api/exit", { jar }));
}

beforeAll(async () => {
  postgres = new pg.Client({
    connectionString: requiredEnv("DIRECT_DATABASE_URL"),
  });
  await postgres.connect();
  baseline = await baselineAssignmentIds(postgres);
});

afterEach(async () => {
  process.env.DEMO_ENABLED = "1";
  await purgeAndDeleteNewAssignments(postgres, baseline, (id) =>
    purgeDemoAssignment(id),
  );
});

afterAll(async () => {
  try {
    if (originalDemoEnabled === undefined) {
      delete process.env.DEMO_ENABLED;
    } else {
      process.env.DEMO_ENABLED = originalDemoEnabled;
    }
  } finally {
    await postgres?.end();
  }
});

describe("demo capacity and per-IP ledger", () => {
  it("stops the ninth active assignment with busy/no-store/no cookie, frees a slot on reset and creates no orphan users", async () => {
    process.env.DEMO_ENABLED = "1";
    const beforeActive = await activeDemoCount(postgres);
    expect(beforeActive).toBe(0);
    const started: Array<{ jar: DemoJar; token: string }> = [];
    try {
      for (let index = 0; index < 8; index += 1) {
        const result = await start(`203.0.113.${100 + index}`);
        expect(result.response.status).toBe(303);
        expect(result.response.headers.get("location")).toMatch(
          /^\/demo\/o\/[a-z0-9-]+\/tickets\/1046$/,
        );
        expect(result.jar.get(DEMO_ASSIGNMENT_COOKIE)).toBeTruthy();
        started.push(result);
      }
      expect(await activeDemoCount(postgres)).toBe(8);
      const authUsersAtCap = await countDemoAuthUsers(postgres);
      expect(authUsersAtCap).toBe(24);
      const busyIp = "198.51.100.200";
      const busy = await startRoute(
        postRequest("/demo/api/start", {
          headers: { "x-forwarded-for": busyIp },
        }),
      );
      expect(busy.status).toBe(303);
      expect(busy.headers.get("location")).toBe("/demo?demo=busy");
      expect(busy.headers.get("cache-control")).toContain("no-store");
      expect(busy.headers.get("set-cookie")).toBeNull();
      expect(busy.headers.getSetCookie()).toEqual([]);
      expect(await activeDemoCount(postgres)).toBe(8);
      expect(await countDemoAuthUsers(postgres)).toBe(authUsersAtCap);

      // Reset frees the current active slot before claiming a fresh one.
      const target = started[0]!;
      const targetRow = await assignmentByTokenHash(
        postgres,
        hashDemoToken(target.token),
      );
      expect(targetRow).not.toBeNull();
      const resetResponse = await resetRoute(
        postRequest("/demo/api/reset", {
          jar: target.jar,
          headers: { "x-forwarded-for": "203.0.113.100" },
        }),
      );
      expect(resetResponse.status).toBe(303);
      expect(resetResponse.headers.get("location")).toBe(
        "/demo/o/harbour-supply/tickets/1046",
      );
      expect(resetResponse.headers.get("cache-control")).toContain("no-store");
      const newJar = jarFromResponse(resetResponse, target.jar);
      const newToken = newJar.get(DEMO_ASSIGNMENT_COOKIE) ?? "";
      expect(newToken).not.toBe(target.token);
      expect(await activeDemoCount(postgres)).toBe(8);
      expect(
        (await assignmentByTokenHash(postgres, hashDemoToken(target.token)))
          ?.state,
      ).toBe("purged");
      const newRow = await assignmentByTokenHash(
        postgres,
        hashDemoToken(newToken),
      );
      expect(newRow?.state).toBe("active");
      expect(newRow?.id).not.toBe(targetRow!.id);
      expect(await countDemoAuthUsers(postgres)).toBe(authUsersAtCap);
      expect(await countDemoAuthUsers(postgres, targetRow!.id)).toBe(0);

      const stillBusy = await startRoute(
        postRequest("/demo/api/start", {
          headers: { "x-forwarded-for": "198.51.100.201" },
        }),
      );
      expect(stillBusy.status).toBe(303);
      expect(stillBusy.headers.get("location")).toBe("/demo?demo=busy");
      expect(stillBusy.headers.get("set-cookie")).toBeNull();

      started[0] = { jar: newJar, token: newToken };
      for (const item of started) {
        await exit(item.jar);
      }
      expect(await activeDemoCount(postgres)).toBe(0);
      expect(await countDemoAuthUsers(postgres)).toBe(0);
    } finally {
      for (const item of started) {
        if (item.jar.has(DEMO_ASSIGNMENT_COOKIE)) {
          await exit(item.jar);
        }
      }
    }
  }, 180_000);

  it("enforces the per-IP issuance ledger including reset headroom and rejects the stale cookie on busy", async () => {
    process.env.DEMO_ENABLED = "1";
    const ip = "198.51.100.77";
    const first = await start(ip);
    expect(first.response.status).toBe(303);
    const firstRow = await assignmentByTokenHash(
      postgres,
      hashDemoToken(first.token),
    );
    expect(firstRow).not.toBeNull();
    const ipHash = hashDemoIp(ip);
    expect(firstRow!.ipHash).toBe(ipHash);
    const ledgerBefore = await postgres.query<{ total: number }>(
      "select count(*)::int as total from private.demo_issuance where ip_hash = $1",
      [ipHash],
    );
    expect(ledgerBefore.rows[0]?.total).toBe(1);

    // Simulate seven earlier issued assignments from this IP: 8 used of 10.
    await postgres.query(
      `insert into private.demo_issuance (ip_hash, assignment_id, issued_at)
         select $1, $2, now() - (g || ' minutes')::interval
           from generate_series(1, 7) as g`,
      [ipHash, firstRow!.id],
    );

    const reset1 = await resetRoute(
      postRequest("/demo/api/reset", {
        jar: first.jar,
        headers: { "x-forwarded-for": ip },
      }),
    );
    expect(reset1.status).toBe(303);
    expect(reset1.headers.get("location")).toBe(
      "/demo/o/harbour-supply/tickets/1046",
    );
    const jar2 = jarFromResponse(reset1, first.jar);
    const token2 = jar2.get(DEMO_ASSIGNMENT_COOKIE) ?? "";
    expect(token2).not.toBe(first.token);
    const row2 = await assignmentByTokenHash(postgres, hashDemoToken(token2));
    expect(row2?.state).toBe("active");

    const reset2 = await resetRoute(
      postRequest("/demo/api/reset", {
        jar: jar2,
        headers: { "x-forwarded-for": ip },
      }),
    );
    expect(reset2.status).toBe(303);
    expect(reset2.headers.get("location")).toBe(
      "/demo/o/harbour-supply/tickets/1046",
    );
    const jar3 = jarFromResponse(reset2, jar2);
    const token3 = jar3.get(DEMO_ASSIGNMENT_COOKIE) ?? "";
    expect(token3).not.toBe(token2);
    const row3 = await assignmentByTokenHash(postgres, hashDemoToken(token3));
    expect(row3?.state).toBe("active");
    const ledgerAtLimit = await postgres.query<{ total: number }>(
      "select count(*)::int as total from private.demo_issuance where ip_hash = $1",
      [ipHash],
    );
    expect(ledgerAtLimit.rows[0]?.total).toBe(10);

    const assignmentsBeforeBusy = await countDemoAssignmentsOutsideBaseline(
      postgres,
      baseline,
    );
    const busy = await resetRoute(
      postRequest("/demo/api/reset", {
        jar: jar3,
        headers: { "x-forwarded-for": ip },
      }),
    );
    expect(busy.status).toBe(303);
    expect(busy.headers.get("location")).toBe("/demo?demo=busy");
    expect(busy.headers.get("cache-control")).toContain("no-store");
    expect(busy.headers.get("set-cookie")).toBeNull();
    expect(busy.headers.getSetCookie()).toEqual([]);
    // The old assignment was purged before the failed claim; no new row or
    // issuance was created and no Auth identities remain.
    expect(
      (await assignmentByTokenHash(postgres, hashDemoToken(token3)))?.state,
    ).toBe("purged");
    const assignmentsAfterBusy = await countDemoAssignmentsOutsideBaseline(
      postgres,
      baseline,
    );
    expect(assignmentsAfterBusy).toBe(assignmentsBeforeBusy);
    const ledgerAfterBusy = await postgres.query<{ total: number }>(
      "select count(*)::int as total from private.demo_issuance where ip_hash = $1",
      [ipHash],
    );
    expect(ledgerAfterBusy.rows[0]?.total).toBe(10);
    expect(await countDemoAuthUsers(postgres)).toBe(0);
    expect(await activeDemoCount(postgres)).toBe(0);

    const staleSwitch = await switchRoute(
      postRequest("/demo/api/switch", {
        jar: jar3,
        headers: { "content-type": "application/x-www-form-urlencoded" },
        body: "persona=customer",
      }),
    );
    expect(staleSwitch.status).toBe(303);
    expect(staleSwitch.headers.get("location")).toBe("/demo?demo=expired");
    const staleSwitchClears = staleSwitch.headers.getSetCookie().join("\n");
    expect(staleSwitchClears).toContain("tcktr_demo_assignment=;");
    expect(staleSwitchClears).toContain("tcktr_demo_tour=;");
    expect(staleSwitchClears).toMatch(/tcktr-demo-auth-token=;/);
    expect(staleSwitchClears).not.toContain("tcktr-real-auth-token");
  }, 120_000);
});
