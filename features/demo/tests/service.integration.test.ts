import { randomUUID } from "node:crypto";
import { sql } from "drizzle-orm";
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
import { POST as startRoute } from "@/app/demo/api/start/route";
import { GET as startGet } from "@/app/demo/api/start/route";
import { POST as switchRoute } from "@/app/demo/api/switch/route";
import { POST as resetRoute } from "@/app/demo/api/reset/route";
import { POST as exitRoute } from "@/app/demo/api/exit/route";
import {
  DEMO_ASSIGNMENT_COOKIE,
  DEMO_TOUR_COOKIE,
} from "@/features/demo/server/cookies";
import { DEMO_PEOPLE, demoMissionTicketPath } from "@/features/demo/domain";
import { hashDemoIp, hashDemoToken } from "@/features/demo/server/request";
import { purgeDemoAssignment } from "@/features/demo/server/purge";
import { createOrganization } from "@/features/organizations/mutations";
import { listOrganizationsForClaims } from "@/features/organizations/queries";
import { resolveOrganizationForClaims } from "@/lib/tenant/resolve-organization";
import { withUserTransaction } from "@/lib/db/with-user-transaction";
import {
  createIntegrationAdminClient,
  createIntegrationRun,
} from "@/tests/support/integration-run";
import { requiredEnv } from "@/tests/support/env";
import { withDemoFixtureTriggersDisabled } from "./demo-fixtures";
import {
  activeDemoCount,
  assignmentByTokenHash,
  baselineAssignmentIds,
  countDemoAssignmentsOutsideBaseline,
  countDemoAuthUsers,
  demoAuthUsersForAssignment,
  jarFromResponse,
  postRequest,
  purgeAndDeleteNewAssignments,
  sessionFromJar,
  type DemoJar,
} from "./service-helpers";

const run = createIntegrationRun("demo-service");
const admin = createIntegrationAdminClient();
const PNG = new Uint8Array([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d,
]);

let postgres: pg.Client;
let baseline: Set<string>;
const originalDemoEnabled = process.env.DEMO_ENABLED;
const originalCronSecret = process.env.CRON_SECRET;

const ORIGIN = "http://localhost:3000";

async function startViaRoute(
  ip: string,
  previousJar?: DemoJar,
): Promise<{
  response: Response;
  jar: DemoJar;
  token: string;
}> {
  const response = await startRoute(
    postRequest("/demo/api/start", {
      jar: previousJar,
      headers: { "x-forwarded-for": ip },
    }),
  );
  const jar = jarFromResponse(response, previousJar);
  const token = jar.get(DEMO_ASSIGNMENT_COOKIE) ?? "";
  return { response, jar, token };
}

async function switchViaRoute(
  jar: DemoJar,
  persona: "customer" | "agent" | "owner",
  options: { json?: boolean; intent?: "mission" } = {},
): Promise<{ response: Response; jar: DemoJar }> {
  const fields: Record<string, string> = { persona };
  if (options.intent) fields.intent = options.intent;
  const response = await switchRoute(
    postRequest("/demo/api/switch", {
      jar,
      headers: {
        "content-type": options.json
          ? "application/json"
          : "application/x-www-form-urlencoded",
      },
      body: options.json
        ? JSON.stringify(fields)
        : new URLSearchParams(fields).toString(),
    }),
  );
  return { response, jar: jarFromResponse(response, jar) };
}

async function expireAssignment(assignmentId: string): Promise<void> {
  await postgres.query(
    `update private.demo_assignments
        set idle_expires_at = now() - interval '1 minute',
            expires_at = now() - interval '1 minute'
      where id = $1`,
    [assignmentId],
  );
}

async function objectBytes(bucket: string, path: string) {
  const result = await admin.storage.from(bucket).download(path);
  if (result.error || !result.data) return null;
  return new Uint8Array(await result.data.arrayBuffer());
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
  if (originalCronSecret === undefined) {
    delete process.env.CRON_SECRET;
  } else {
    process.env.CRON_SECRET = originalCronSecret;
  }
  await purgeAndDeleteNewAssignments(postgres, baseline, (id) =>
    purgeDemoAssignment(id),
  );
  vi.restoreAllMocks();
});

afterAll(async () => {
  try {
    if (originalDemoEnabled === undefined) {
      delete process.env.DEMO_ENABLED;
    } else {
      process.env.DEMO_ENABLED = originalDemoEnabled;
    }
    await purgeAndDeleteNewAssignments(postgres, baseline, (id) =>
      purgeDemoAssignment(id),
    );
  } finally {
    await postgres?.end();
  }
});

describe("demo lifecycle service over real local Auth, Storage and RLS", () => {
  it("start provisions fresh identities and a real session that loads Harbour Supply", async () => {
    process.env.DEMO_ENABLED = "1";
    const ip = "203.0.113.10";
    const { response, jar, token } = await startViaRoute(ip);
    expect(response.status).toBe(303);
    expect(response.headers.get("cache-control")).toContain("no-store");
    expect(response.headers.get("location")).toBe(
      "/demo/o/harbour-supply/tickets/1046",
    );

    const setCookies = response.headers.getSetCookie();
    const demoLine = setCookies.find((line) =>
      line.startsWith(`${DEMO_ASSIGNMENT_COOKIE}=`),
    );
    expect(demoLine).toBeDefined();
    expect(demoLine).toMatch(/HttpOnly/i);
    expect(demoLine).toMatch(/SameSite=lax/i);
    expect(demoLine).toContain("Path=/");
    expect(
      setCookies.some((line) => line.startsWith("tcktr-demo-auth-token=")),
    ).toBe(true);

    const row = await assignmentByTokenHash(postgres, hashDemoToken(token));
    expect(row).not.toBeNull();
    expect(row?.state).toBe("active");
    expect(row?.organizationSlug).toBe("harbour-supply");
    expect(row?.ipHash).toBe(hashDemoIp(ip));
    expect(row?.ipHash).not.toContain(ip);
    const rawTokenRows = await postgres.query(
      "select 1 from private.demo_assignments where token_hash = $1",
      [token],
    );
    expect(rawTokenRows.rowCount).toBe(0);

    const authUsers = await demoAuthUsersForAssignment(postgres, row!.id);
    expect(authUsers).toHaveLength(3);
    expect(new Set(authUsers.map((user) => user.email))).toEqual(
      new Set([
        `demo-${row!.id}-customer@demo.invalid`,
        `demo-${row!.id}-agent@demo.invalid`,
        `demo-${row!.id}-owner@demo.invalid`,
      ]),
    );
    expect(new Set(authUsers.map((user) => user.id))).toEqual(
      new Set([row!.customerId, row!.agentId, row!.ownerId]),
    );

    const session = await sessionFromJar(jar);
    expect(session.user?.id).toBe(row!.customerId);
    expect(session.user?.email).toBe(`demo-${row!.id}-customer@demo.invalid`);
    expect(session.claims?.sub).toBe(row!.customerId);
    const resolved = await resolveOrganizationForClaims(
      session.claims,
      "harbour-supply",
    );
    expect(resolved).toMatchObject({
      organization: { id: row!.organizationId, slug: "harbour-supply" },
      membership: { role: "customer", status: "active" },
    });
    const mission = await withUserTransaction(session.claims, (tx) =>
      tx.execute<{ number: number; subject: string }>(
        sql`select number, subject from public.tickets
             where organization_id = ${row!.organizationId}::uuid
               and number = 1046`,
        "objects",
      ),
    );
    expect(mission[0]?.subject).toBe("Refund missing from February invoice");
  });

  it("creates each persona Auth user with full_name metadata for header labels and cleans them up", async () => {
    process.env.DEMO_ENABLED = "1";
    const started = await startViaRoute("203.0.113.9");
    expect(started.response.status).toBe(303);
    const row = await assignmentByTokenHash(
      postgres,
      hashDemoToken(started.token),
    );
    expect(row).not.toBeNull();
    const personaIds = {
      customer: row!.customerId,
      agent: row!.agentId,
      owner: row!.ownerId,
    } as const;
    for (const persona of ["customer", "agent", "owner"] as const) {
      const user = await admin.auth.admin.getUserById(personaIds[persona]!);
      expect(user.error).toBeNull();
      expect(user.data.user?.user_metadata?.full_name).toBe(
        DEMO_PEOPLE[persona].name,
      );
      expect(user.data.user?.app_metadata).toMatchObject({
        tcktr_demo: true,
        demo_assignment_id: row!.id,
        demo_persona: persona,
      });
    }

    const exited = await exitRoute(
      postRequest("/demo/api/exit", { jar: started.jar }),
    );
    expect(exited.status).toBe(303);
    expect(await demoAuthUsersForAssignment(postgres, row!.id)).toEqual([]);
    expect(await countDemoAuthUsers(postgres, row!.id)).toBe(0);
  });

  it("switch mints the mapped real session for each persona and landing", async () => {
    process.env.DEMO_ENABLED = "1";
    const started = await startViaRoute("203.0.113.11");
    expect(started.response.status).toBe(303);
    const row = await assignmentByTokenHash(
      postgres,
      hashDemoToken(started.token),
    );
    expect(row).not.toBeNull();
    let jar = started.jar;
    const tourValue = `free:${row!.id}`;
    jar.set(DEMO_TOUR_COOKIE, tourValue);

    const expectations = [
      [
        "customer",
        `/demo/o/${row!.organizationSlug}/tickets`,
        "customer",
        false,
      ],
      ["agent", `/demo/o/${row!.organizationSlug}`, "agent", false],
      ["owner", `/demo/o/${row!.organizationSlug}`, "owner", true],
    ] as const;

    for (const [persona, location, role, useJson] of expectations) {
      const previousAuth = jar.get("tcktr-demo-auth-token");
      const { response, jar: nextJar } = await switchViaRoute(jar, persona, {
        json: useJson,
      });
      expect(response.status).toBe(303);
      expect(response.headers.get("location")).toBe(location);
      expect(response.headers.get("cache-control")).toContain("no-store");
      expect(
        response.headers
          .getSetCookie()
          .some((line) => line.startsWith("tcktr-demo-auth-token=")),
      ).toBe(true);
      expect(nextJar.get(DEMO_ASSIGNMENT_COOKIE)).toBe(started.token);
      expect(nextJar.get(DEMO_TOUR_COOKIE)).toBe(tourValue);
      expect(
        response.headers
          .getSetCookie()
          .some((line) => line.startsWith(`${DEMO_TOUR_COOKIE}=`)),
      ).toBe(false);
      jar = nextJar;
      expect(jar.get("tcktr-demo-auth-token")).not.toBe(previousAuth);

      const session = await sessionFromJar(jar);
      const expectedId =
        row![
          persona === "customer"
            ? "customerId"
            : persona === "agent"
              ? "agentId"
              : "ownerId"
        ];
      expect(session.user?.id).toBe(expectedId);
      expect(session.user?.id).not.toBe(
        row!.ownerId === expectedId ? row!.customerId : row!.ownerId,
      );
      expect(session.claims?.sub).toBe(expectedId);
      const resolved = await resolveOrganizationForClaims(
        session.claims,
        row!.organizationSlug!,
      );
      expect(resolved?.membership.role).toBe(role);
      for (const otherId of [row!.customerId, row!.agentId, row!.ownerId]) {
        if (otherId !== expectedId) expect(session.user?.id).not.toBe(otherId);
      }
    }
  });

  it("switch intent=mission lands Maya and Jordan on the real mission ticket, Paul on the dashboard, preserving the tour cookie", async () => {
    process.env.DEMO_ENABLED = "1";
    const started = await startViaRoute("203.0.113.20");
    const row = await assignmentByTokenHash(
      postgres,
      hashDemoToken(started.token),
    );
    expect(row).not.toBeNull();
    let jar = started.jar;
    const tourValue = `free:${row!.id}`;
    jar.set(DEMO_TOUR_COOKIE, tourValue);

    const expectations = [
      [
        "customer",
        `${demoMissionTicketPath(row!.organizationSlug!)}?tour=continue`,
        row!.customerId,
        false,
      ],
      [
        "agent",
        `${demoMissionTicketPath(row!.organizationSlug!)}?tour=continue`,
        row!.agentId,
        true,
      ],
      [
        "owner",
        `/demo/o/${row!.organizationSlug}?tour=continue`,
        row!.ownerId,
        false,
      ],
    ] as const;

    for (const [persona, location, userId, useJson] of expectations) {
      const { response, jar: nextJar } = await switchViaRoute(jar, persona, {
        json: useJson,
        intent: "mission",
      });
      expect(response.status, persona).toBe(303);
      expect(response.headers.get("location"), persona).toBe(location);
      expect(response.headers.get("cache-control")).toContain("no-store");
      expect(nextJar.get(DEMO_ASSIGNMENT_COOKIE)).toBe(started.token);
      expect(nextJar.get(DEMO_TOUR_COOKIE)).toBe(tourValue);
      expect(
        response.headers
          .getSetCookie()
          .some((line) => line.startsWith(`${DEMO_TOUR_COOKIE}=`)),
      ).toBe(false);
      const session = await sessionFromJar(nextJar);
      expect(session.user?.id, persona).toBe(userId);
      expect(session.claims?.sub, persona).toBe(userId);
      jar = nextJar;
    }
  });

  it("mission switch falls back to the safe landing when target claims cannot read the mission ticket", async () => {
    process.env.DEMO_ENABLED = "1";
    const started = await startViaRoute("203.0.113.21");
    const row = await assignmentByTokenHash(
      postgres,
      hashDemoToken(started.token),
    );
    expect(row).not.toBeNull();
    await postgres.query(
      `update public.memberships
          set status = 'removed'
        where organization_id = $1
          and user_id = any($2::uuid[])`,
      [row!.organizationId, [row!.customerId, row!.agentId]],
    );

    let jar = started.jar;
    const tourValue = `free:${row!.id}`;
    jar.set(DEMO_TOUR_COOKIE, tourValue);
    const fallbacks = [
      [
        "customer",
        `/demo/o/${row!.organizationSlug}/tickets?tour=continue`,
        row!.customerId,
      ],
      ["agent", `/demo/o/${row!.organizationSlug}?tour=continue`, row!.agentId],
    ] as const;

    for (const [persona, location, userId] of fallbacks) {
      const { response, jar: nextJar } = await switchViaRoute(jar, persona, {
        intent: "mission",
      });
      expect(response.status, persona).toBe(303);
      expect(response.headers.get("location"), persona).toBe(location);
      expect(response.headers.get("cache-control")).toContain("no-store");
      expect(nextJar.get(DEMO_TOUR_COOKIE)).toBe(tourValue);
      expect(
        response.headers
          .getSetCookie()
          .some((line) => line.startsWith(`${DEMO_TOUR_COOKIE}=`)),
      ).toBe(false);
      const session = await sessionFromJar(nextJar);
      expect(session.user?.id, persona).toBe(userId);
      expect(
        await resolveOrganizationForClaims(
          session.claims,
          row!.organizationSlug!,
        ),
      ).toBeNull();
      jar = nextJar;
    }
  });

  it("still mints a real session after membership removal and lets the product deny access", async () => {
    process.env.DEMO_ENABLED = "1";
    const started = await startViaRoute("203.0.113.12");
    const row = await assignmentByTokenHash(
      postgres,
      hashDemoToken(started.token),
    );
    expect(row).not.toBeNull();
    await postgres.query(
      `update public.memberships
          set status = 'removed'
        where organization_id = $1 and user_id = $2`,
      [row!.organizationId, row!.agentId],
    );

    const { response, jar } = await switchViaRoute(started.jar, "agent");
    expect(response.status).toBe(303);
    expect(response.headers.get("location")).toBe(
      `/demo/o/${row!.organizationSlug}`,
    );
    const session = await sessionFromJar(jar);
    expect(session.user?.id).toBe(row!.agentId);
    expect(
      await resolveOrganizationForClaims(
        session.claims,
        row!.organizationSlug!,
      ),
    ).toBeNull();
  });

  it("reset retires and purges the old assignment before issuing fresh IDs and rejecting the old cookie and session", async () => {
    process.env.DEMO_ENABLED = "1";
    const ip = "203.0.113.13";
    const started = await startViaRoute(ip);
    const oldToken = started.token;
    const oldRow = await assignmentByTokenHash(
      postgres,
      hashDemoToken(oldToken),
    );
    expect(oldRow).not.toBeNull();
    const oldSession = await sessionFromJar(started.jar);
    expect(oldSession.user?.id).toBe(oldRow!.customerId);
    expect(oldSession.claims).not.toBeNull();
    await expect(
      createOrganization(oldSession.claims, {
        name: "Stray Demo Org",
        slug: run.slug(`stray-${Date.now()}`),
      }),
    ).rejects.toThrow();
    const activeBeforeReset = await activeDemoCount(postgres);
    started.jar.set(DEMO_TOUR_COOKIE, `free:${oldRow!.id}`);

    const response = await resetRoute(
      postRequest("/demo/api/reset", {
        jar: started.jar,
        headers: { "x-forwarded-for": ip },
      }),
    );
    expect(response.status).toBe(303);
    expect(response.headers.get("cache-control")).toContain("no-store");
    expect(response.headers.get("location")).toBe(
      "/demo/o/harbour-supply/tickets/1046",
    );
    const resetSetCookies = response.headers.getSetCookie();
    const resetTourCookie = resetSetCookies.find((line) =>
      line.startsWith(`${DEMO_TOUR_COOKIE}=`),
    );
    expect(resetTourCookie).toBeDefined();
    expect(resetTourCookie).toMatch(/Max-Age=0/i);
    const newJar = jarFromResponse(response, started.jar);
    expect(newJar.has(DEMO_TOUR_COOKIE)).toBe(false);
    const newToken = newJar.get(DEMO_ASSIGNMENT_COOKIE) ?? "";
    expect(newToken).not.toBe(oldToken);
    expect(newJar.get("tcktr-demo-auth-token")).not.toBe(
      started.jar.get("tcktr-demo-auth-token"),
    );

    const newRow = await assignmentByTokenHash(
      postgres,
      hashDemoToken(newToken),
    );
    expect(newRow).not.toBeNull();
    expect(newRow!.id).not.toBe(oldRow!.id);
    expect(newRow!.organizationId).not.toBe(oldRow!.organizationId);
    expect(newRow!.organizationSlug).toBe("harbour-supply");
    expect(
      new Set([newRow!.customerId, newRow!.agentId, newRow!.ownerId]).size,
    ).toBe(3);
    const oldIds = new Set([
      oldRow!.customerId,
      oldRow!.agentId,
      oldRow!.ownerId,
    ]);
    for (const id of [newRow!.customerId, newRow!.agentId, newRow!.ownerId]) {
      expect(oldIds.has(id)).toBe(false);
    }
    expect(newRow!.state).toBe("active");
    expect(await activeDemoCount(postgres)).toBe(activeBeforeReset);

    const oldAfter = await assignmentByTokenHash(
      postgres,
      hashDemoToken(oldToken),
    );
    expect(oldAfter?.state).toBe("purged");
    expect(oldAfter?.domainPurgedAt).not.toBeNull();
    expect(oldAfter?.purgedAt).not.toBeNull();

    for (const table of [
      "public.organizations",
      "public.organization_slugs",
      "public.memberships",
      "public.tickets",
      "public.messages",
      "public.message_attachments",
      "public.notifications",
      "public.audit_events",
    ]) {
      const orgColumn =
        table === "public.organizations" ? "id" : "organization_id";
      const result = await postgres.query<{ total: number }>(
        `select count(*)::int as total from ${table}
          where ${orgColumn} = any($1::uuid[])`,
        [[oldRow!.organizationId]],
      );
      expect(result.rows[0]?.total, table).toBe(0);
    }
    const profilesAfterReset = await postgres.query<{ total: number }>(
      `select count(*)::int as total from public.profiles
        where id = any($1::uuid[])`,
      [[oldRow!.customerId, oldRow!.agentId, oldRow!.ownerId]],
    );
    expect(profilesAfterReset.rows[0]?.total).toBe(0);
    expect(await demoAuthUsersForAssignment(postgres, oldRow!.id)).toEqual([]);
    expect(await countDemoAuthUsers(postgres, oldRow!.id)).toBe(0);

    const newSession = await sessionFromJar(newJar);
    expect(newSession.user?.id).toBe(newRow!.customerId);
    expect(newSession.user?.id).not.toBe(oldRow!.customerId);

    // The retired token cookie and stale auth cookie cannot be redeemed.
    const oldCookieSwitch = await switchViaRoute(started.jar, "agent");
    expect(oldCookieSwitch.response.status).toBe(303);
    expect(oldCookieSwitch.response.headers.get("location")).toBe(
      "/demo?demo=expired",
    );
    const oldCookieSwitchClears = oldCookieSwitch.response.headers
      .getSetCookie()
      .join("\n");
    expect(oldCookieSwitchClears).toContain(`${DEMO_ASSIGNMENT_COOKIE}=;`);
    expect(oldCookieSwitchClears).toContain(`${DEMO_TOUR_COOKIE}=;`);
    expect(oldCookieSwitchClears).toMatch(/tcktr-demo-auth-token=;/);
    expect(oldCookieSwitchClears).not.toContain("tcktr-real-auth-token");

    const oldJarSession = await sessionFromJar(started.jar);
    expect(oldJarSession.user).toBeNull();
    expect(
      await resolveOrganizationForClaims(
        oldSession.claims,
        oldRow!.organizationSlug!,
      ),
    ).toBeNull();
    expect(await listOrganizationsForClaims(oldSession.claims)).toEqual([]);
    await expect(
      createOrganization(oldSession.claims, {
        name: "After Reset",
        slug: run.slug("after-reset"),
      }),
    ).rejects.toThrow();
    expect(
      await resolveOrganizationForClaims(
        oldSession.claims,
        oldRow!.organizationSlug!,
      ),
    ).toBeNull();
  });

  it("exit purges domain, Auth users and storage, clears cookies, and is idempotent", async () => {
    process.env.DEMO_ENABLED = "1";
    const started = await startViaRoute("203.0.113.14");
    const row = await assignmentByTokenHash(
      postgres,
      hashDemoToken(started.token),
    );
    expect(row).not.toBeNull();
    const oldSession = await sessionFromJar(started.jar);
    expect(oldSession.user?.id).toBe(row!.customerId);

    const avatarPath = `${row!.customerId}/${randomUUID()}`;
    const avatarUpload = await admin.storage
      .from("avatars")
      .upload(avatarPath, PNG, { contentType: "image/png", upsert: false });
    expect(avatarUpload.error).toBeNull();
    const attachmentId = run.uuid();
    const attachmentPath = attachmentId;
    const uploaded = await admin.storage
      .from("attachments")
      .upload(attachmentPath, PNG, { contentType: "image/png", upsert: false });
    expect(uploaded.error).toBeNull();
    await withDemoFixtureTriggersDisabled(postgres, async () => {
      await postgres.query(
        "update public.profiles set avatar_path = $1 where id = $2",
        [avatarPath, row!.customerId],
      );
      await postgres.query(
        `insert into public.message_attachments
           (id, organization_id, uploaded_by, storage_path, original_filename,
            content_type, size_bytes, status)
         values ($1, $2, $3, $4, 'receipt.png', 'image/png', 10, 'pending')`,
        [attachmentId, row!.organizationId, row!.customerId, attachmentPath],
      );
    });
    expect(await objectBytes("attachments", attachmentPath)).not.toBeNull();
    expect(await objectBytes("avatars", avatarPath)).not.toBeNull();
    started.jar.set(DEMO_TOUR_COOKIE, `free:${row!.id}`);

    const response = await exitRoute(
      postRequest("/demo/api/exit", { jar: started.jar }),
    );
    expect(response.status).toBe(303);
    expect(response.headers.get("location")).toBe("/");
    expect(response.headers.get("cache-control")).toContain("no-store");
    const setCookies = response.headers.getSetCookie().join("\n");
    expect(setCookies).toContain(`${DEMO_ASSIGNMENT_COOKIE}=;`);
    expect(setCookies).toContain(`${DEMO_TOUR_COOKIE}=;`);
    expect(setCookies).toMatch(/tcktr-demo-auth-token=;/);
    expect(setCookies).toContain("Max-Age=0");
    const clearedJar = jarFromResponse(response, started.jar);
    expect(clearedJar.has(DEMO_ASSIGNMENT_COOKIE)).toBe(false);
    expect(clearedJar.has(DEMO_TOUR_COOKIE)).toBe(false);
    expect(clearedJar.has("tcktr-demo-auth-token")).toBe(false);

    const after = await assignmentByTokenHash(
      postgres,
      hashDemoToken(started.token),
    );
    expect(after?.state).toBe("purged");
    expect(await demoAuthUsersForAssignment(postgres, row!.id)).toEqual([]);
    expect(await objectBytes("attachments", attachmentPath)).toBeNull();
    expect(await objectBytes("avatars", avatarPath)).toBeNull();
    for (const table of [
      "public.organizations",
      "public.memberships",
      "public.profiles",
      "public.message_attachments",
    ]) {
      const column =
        table === "public.organizations"
          ? "id"
          : table === "public.profiles"
            ? "id"
            : "organization_id";
      const values =
        table === "public.profiles"
          ? [row!.customerId, row!.agentId, row!.ownerId]
          : [row!.organizationId];
      const result = await postgres.query<{ total: number }>(
        `select count(*)::int as total from ${table} where ${column} = any($1::uuid[])`,
        [values],
      );
      expect(result.rows[0]?.total, table).toBe(0);
    }
    const oldSessionAfter = await sessionFromJar(started.jar);
    expect(oldSessionAfter.user).toBeNull();
    expect(
      await resolveOrganizationForClaims(
        oldSession.claims,
        row!.organizationSlug!,
      ),
    ).toBeNull();

    const assignmentsAfterExit = await countDemoAssignmentsOutsideBaseline(
      postgres,
      baseline,
    );
    const firstExit = await exitRoute(
      postRequest("/demo/api/exit", { jar: started.jar }),
    );
    expect(firstExit.status).toBe(303);
    expect(firstExit.headers.get("location")).toBe("/");
    const noCookieExit = await exitRoute(postRequest("/demo/api/exit"));
    expect(noCookieExit.status).toBe(303);
    expect(noCookieExit.headers.get("location")).toBe("/");
    expect(noCookieExit.headers.get("cache-control")).toContain("no-store");
    const assignmentsAfterReplay = await countDemoAssignmentsOutsideBaseline(
      postgres,
      baseline,
    );
    expect(assignmentsAfterReplay).toBe(assignmentsAfterExit);
  });

  it("rejects expired assignments on switch and reset without minting and retires them", async () => {
    process.env.DEMO_ENABLED = "1";
    const first = await startViaRoute("203.0.113.15");
    const firstRow = await assignmentByTokenHash(
      postgres,
      hashDemoToken(first.token),
    );
    expect(firstRow).not.toBeNull();
    await expireAssignment(firstRow!.id);

    const switchExpired = await switchViaRoute(first.jar, "owner");
    expect(switchExpired.response.status).toBe(303);
    expect(switchExpired.response.headers.get("location")).toBe(
      "/demo?demo=expired",
    );
    const switchExpiredClears = switchExpired.response.headers
      .getSetCookie()
      .join("\n");
    expect(switchExpiredClears).toContain(`${DEMO_ASSIGNMENT_COOKIE}=;`);
    expect(switchExpiredClears).toContain(`${DEMO_TOUR_COOKIE}=;`);
    expect(switchExpiredClears).toMatch(/tcktr-demo-auth-token=;/);
    expect(switchExpiredClears).not.toContain("tcktr-real-auth-token");
    const afterSwitch = await assignmentByTokenHash(
      postgres,
      hashDemoToken(first.token),
    );
    expect(afterSwitch?.state).toBe("purged");
    expect(await demoAuthUsersForAssignment(postgres, firstRow!.id)).toEqual(
      [],
    );

    const second = await startViaRoute("203.0.113.16");
    const secondRow = await assignmentByTokenHash(
      postgres,
      hashDemoToken(second.token),
    );
    expect(secondRow).not.toBeNull();
    await expireAssignment(secondRow!.id);
    const totalAssignmentsBefore = await countDemoAssignmentsOutsideBaseline(
      postgres,
      baseline,
    );
    const resetExpired = await resetRoute(
      postRequest("/demo/api/reset", {
        jar: second.jar,
        headers: { "x-forwarded-for": "203.0.113.16" },
      }),
    );
    expect(resetExpired.status).toBe(303);
    expect(resetExpired.headers.get("location")).toBe("/demo?demo=expired");
    const resetExpiredClears = resetExpired.headers.getSetCookie().join("\n");
    expect(resetExpiredClears).toContain(`${DEMO_ASSIGNMENT_COOKIE}=;`);
    expect(resetExpiredClears).toContain(`${DEMO_TOUR_COOKIE}=;`);
    expect(resetExpiredClears).toMatch(/tcktr-demo-auth-token=;/);
    expect(resetExpiredClears).not.toContain("tcktr-real-auth-token");
    const afterReset = await assignmentByTokenHash(
      postgres,
      hashDemoToken(second.token),
    );
    expect(afterReset?.state).toBe("purged");
    const assignmentsAfter = await countDemoAssignmentsOutsideBaseline(
      postgres,
      baseline,
    );
    expect(assignmentsAfter).toBe(totalAssignmentsBefore);
    expect(await activeDemoCount(postgres)).toBe(0);
  });

  it("isolates cross-assignment cookies so each token resolves only its own assignment", async () => {
    process.env.DEMO_ENABLED = "1";
    const a = await startViaRoute("203.0.113.17");
    const b = await startViaRoute("203.0.113.18");
    const rowA = await assignmentByTokenHash(postgres, hashDemoToken(a.token));
    const rowB = await assignmentByTokenHash(postgres, hashDemoToken(b.token));
    expect(rowA).not.toBeNull();
    expect(rowB).not.toBeNull();
    expect(rowA!.id).not.toBe(rowB!.id);
    expect(rowA!.organizationId).not.toBe(rowB!.organizationId);

    const switchedA = await switchViaRoute(a.jar, "agent");
    expect(switchedA.response.status).toBe(303);
    expect(switchedA.response.headers.get("location")).toBe(
      `/demo/o/${rowA!.organizationSlug}`,
    );
    const sessionA = await sessionFromJar(switchedA.jar);
    expect(sessionA.user?.id).toBe(rowA!.agentId);
    expect(sessionA.user?.id).not.toBe(rowB!.agentId);

    const switchedB = await switchViaRoute(b.jar, "owner");
    expect(switchedB.response.status).toBe(303);
    expect(switchedB.response.headers.get("location")).toBe(
      `/demo/o/${rowB!.organizationSlug}`,
    );
    const sessionB = await sessionFromJar(switchedB.jar);
    expect(sessionB.user?.id).toBe(rowB!.ownerId);
    expect(sessionB.user?.id).not.toBe(rowA!.ownerId);
    expect(
      await resolveOrganizationForClaims(
        sessionB.claims,
        rowA!.organizationSlug!,
      ),
    ).toBeNull();

    // A mixed jar resolves the assignment named by its cookie, not its auth cookie.
    const mixed = new Map(switchedA.jar);
    mixed.set(DEMO_ASSIGNMENT_COOKIE, b.token);
    const switchedMixed = await switchViaRoute(mixed, "customer");
    expect(switchedMixed.response.status).toBe(303);
    expect(switchedMixed.response.headers.get("location")).toBe(
      `/demo/o/${rowB!.organizationSlug}/tickets`,
    );
    const mixedSession = await sessionFromJar(switchedMixed.jar);
    expect(mixedSession.user?.id).toBe(rowB!.customerId);
    expect(mixedSession.user?.id).not.toBe(rowA!.customerId);
  });

  it("rejects bad methods, origins, persona input and the kill switch without provisioning or auth users", async () => {
    process.env.DEMO_ENABLED = "1";
    const beforeAssignments = await countDemoAssignmentsOutsideBaseline(
      postgres,
      baseline,
    );
    const beforeAuthUsers = await countDemoAuthUsers(postgres);

    const getStart = await startGet(
      new Request(`${ORIGIN}/demo/api/start`, { method: "GET" }),
    );
    expect(getStart.status).toBe(405);
    expect(getStart.headers.get("cache-control")).toContain("no-store");
    expect(getStart.headers.get("set-cookie")).toBeNull();

    for (const response of [
      await startRoute(postRequest("/demo/api/start", { omitOrigin: true })),
      await resetRoute(postRequest("/demo/api/reset", { omitOrigin: true })),
      await exitRoute(postRequest("/demo/api/exit", { omitOrigin: true })),
      await startRoute(
        postRequest("/demo/api/start", {
          headers: { origin: "https://evil.example" },
        }),
      ),
      await switchRoute(
        postRequest("/demo/api/switch", {
          body: "persona=agent",
          headers: { origin: "https://evil.example" },
        }),
      ),
    ]) {
      expect(response.status).toBe(403);
      expect(response.headers.get("cache-control")).toContain("no-store");
      expect(response.headers.get("set-cookie")).toBeNull();
    }

    const invalidPersona = await switchRoute(
      postRequest("/demo/api/switch", {
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ persona: "admin" }),
      }),
    );
    expect(invalidPersona.status).toBe(400);
    expect(invalidPersona.headers.get("cache-control")).toContain("no-store");
    expect(invalidPersona.headers.get("set-cookie")).toBeNull();

    const invalidIntent = await switchRoute(
      postRequest("/demo/api/switch", {
        headers: { "content-type": "application/x-www-form-urlencoded" },
        body: "persona=agent&intent=free",
      }),
    );
    expect(invalidIntent.status).toBe(400);
    expect(invalidIntent.headers.get("cache-control")).toContain("no-store");
    expect(invalidIntent.headers.get("set-cookie")).toBeNull();
    expect(await invalidIntent.json()).toEqual({ error: "Invalid intent" });

    delete process.env.DEMO_ENABLED;
    for (const response of [
      await startRoute(postRequest("/demo/api/start")),
      await switchRoute(
        postRequest("/demo/api/switch", { body: "persona=agent" }),
      ),
      await resetRoute(postRequest("/demo/api/reset")),
      await exitRoute(postRequest("/demo/api/exit")),
    ]) {
      expect(response.status).toBe(404);
      expect(response.headers.get("cache-control")).toContain("no-store");
      expect(response.headers.get("set-cookie")).toBeNull();
      expect(await response.text()).toBe("");
    }

    const afterAssignments = await countDemoAssignmentsOutsideBaseline(
      postgres,
      baseline,
    );
    expect(afterAssignments).toBe(beforeAssignments);
    expect(await countDemoAuthUsers(postgres)).toBe(beforeAuthUsers);
  });

  it("drains a running sweep through cron with counts only and no leftover rows", async () => {
    process.env.DEMO_ENABLED = "1";
    process.env.CRON_SECRET = "demo-integration-cron";
    const started = await startViaRoute("203.0.113.19");
    const row = await assignmentByTokenHash(
      postgres,
      hashDemoToken(started.token),
    );
    expect(row).not.toBeNull();
    await expireAssignment(row!.id);

    const unauthorized = await (
      await import("@/app/api/cron/demo/route")
    ).GET(new Request(`${ORIGIN}/api/cron/demo`));
    expect(unauthorized.status).toBe(401);
    expect(unauthorized.headers.get("cache-control")).toContain("no-store");

    const response = await (
      await import("@/app/api/cron/demo/route")
    ).GET(
      new Request(`${ORIGIN}/api/cron/demo`, {
        headers: { authorization: "Bearer demo-integration-cron" },
      }),
    );
    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toContain("no-store");
    const summary = (await response.json()) as Record<string, unknown>;
    expect(Object.keys(summary).sort()).toEqual([
      "due",
      "failed",
      "purged",
      "reaped",
    ]);
    expect(summary.failed).toBe(0);
    expect(summary.purged).toBeGreaterThanOrEqual(1);

    const after = await assignmentByTokenHash(
      postgres,
      hashDemoToken(started.token),
    );
    expect(after?.state).toBe("purged");
    expect(await demoAuthUsersForAssignment(postgres, row!.id)).toEqual([]);
    expect(
      await resolveOrganizationForClaims(
        { sub: row!.customerId!, claims: { sub: row!.customerId! } },
        row!.organizationSlug!,
      ),
    ).toBeNull();
  });
});
