import { createClient } from "@supabase/supabase-js";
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
import { POST as exitRoute } from "@/app/demo/api/exit/route";
import { POST as resetRoute } from "@/app/demo/api/reset/route";
import { POST as startRoute } from "@/app/demo/api/start/route";
import { POST as switchRoute } from "@/app/demo/api/switch/route";
import { DEMO_ASSIGNMENT_COOKIE } from "@/features/demo/server/cookies";
import { hashDemoToken } from "@/features/demo/server/request";
import { purgeDemoAssignment } from "@/features/demo/server/purge";
import { requiredEnv } from "@/tests/support/env";
import {
  createIntegrationAdminClient,
  createIntegrationRun,
} from "@/tests/support/integration-run";
import {
  assignmentByTokenHash,
  baselineAssignmentIds,
  jarFromResponse,
  postRequest,
  purgeAndDeleteNewAssignments,
  sessionFromJar,
  type DemoJar,
} from "./service-helpers";

const run = createIntegrationRun("demo-service-hardening");
const admin = createIntegrationAdminClient();
const originalDemoEnabled = process.env.DEMO_ENABLED;

let postgres: pg.Client;
let baseline: Set<string>;

function demoSessionFromJar(jar: DemoJar): {
  access_token: string;
  refresh_token: string;
} {
  let raw = jar.get("tcktr-demo-auth-token") ?? "";
  if (!raw) {
    const chunks: string[] = [];
    for (let index = 0; index < 32; index += 1) {
      const value = jar.get(`tcktr-demo-auth-token.${index}`);
      if (!value) break;
      chunks.push(value);
    }
    raw = chunks.join("");
  }
  expect(raw).not.toBe("");
  const payload = raw.startsWith("base64-")
    ? Buffer.from(raw.slice("base64-".length), "base64url").toString("utf8")
    : raw;
  const parsed = JSON.parse(payload) as {
    access_token?: string;
    refresh_token?: string;
  };
  expect(typeof parsed.access_token).toBe("string");
  expect(typeof parsed.refresh_token).toBe("string");
  return {
    access_token: parsed.access_token!,
    refresh_token: parsed.refresh_token!,
  };
}

async function startViaRoute(ip: string): Promise<{
  response: Response;
  jar: DemoJar;
  token: string;
}> {
  const response = await startRoute(
    postRequest("/demo/api/start", { headers: { "x-forwarded-for": ip } }),
  );
  const jar = jarFromResponse(response);
  const token = jar.get(DEMO_ASSIGNMENT_COOKIE) ?? "";
  return { response, jar, token };
}

async function switchViaRoute(
  jar: DemoJar,
  persona: "customer" | "agent" | "owner",
): Promise<{ response: Response; jar: DemoJar }> {
  const body = new URLSearchParams({ persona }).toString();
  const response = await switchRoute(
    postRequest("/demo/api/switch", {
      jar,
      headers: { "content-type": "application/x-www-form-urlencoded" },
      body,
    }),
  );
  return { response, jar: jarFromResponse(response, jar) };
}

function authClient() {
  return createClient(
    requiredEnv("NEXT_PUBLIC_SUPABASE_URL"),
    requiredEnv("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY"),
    { auth: { persistSession: false, autoRefreshToken: false } },
  );
}

async function refreshSucceeds(refreshToken: string): Promise<boolean> {
  const result = await authClient().auth.refreshSession({
    refresh_token: refreshToken,
  });
  return !result.error && Boolean(result.data.session);
}

async function getUserSucceeds(accessToken: string): Promise<boolean> {
  const result = await authClient().auth.getUser(accessToken);
  return !result.error && Boolean(result.data.user);
}

async function signInWithPassword(
  email: string,
  password: string,
): Promise<boolean> {
  const result = await authClient().auth.signInWithPassword({
    email,
    password,
  });
  return !result.error && Boolean(result.data.session);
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
    await run.cleanup({ db: postgres });
    await postgres?.end();
  }
});

describe("M3 switch identity verification", () => {
  it("rejects legacy/unmarked and marker-mismatched personas without rotating password, touching the assignment or minting a session", async () => {
    process.env.DEMO_ENABLED = "1";
    const started = await startViaRoute("203.0.113.71");
    expect(started.response.status).toBe(303);
    const row = await assignmentByTokenHash(
      postgres,
      hashDemoToken(started.token),
    );
    expect(row).not.toBeNull();
    const ownerId = row!.ownerId!;
    const ownerEmail = `demo-${row!.id}-owner@demo.invalid`;
    const knownPassword = `Known!${run.id}-owner`;
    const setPassword = await admin.auth.admin.updateUserById(ownerId, {
      password: knownPassword,
    });
    expect(setPassword.error).toBeNull();

    const snapshot = async () =>
      (
        await postgres.query<{
          idle_expires_at: Date;
          expires_at: Date;
        }>(
          "select idle_expires_at, expires_at from private.demo_assignments where id = $1",
          [row!.id],
        )
      ).rows[0]!;

    const restoreMarker = () =>
      postgres.query(
        `update auth.users
            set raw_app_meta_data = (raw_app_meta_data - 'tcktr_demo'
              - 'demo_assignment_id' - 'demo_persona')
              || $2::jsonb
          where id = $1`,
        [
          ownerId,
          JSON.stringify({
            tcktr_demo: true,
            demo_assignment_id: row!.id,
            demo_persona: "owner",
          }),
        ],
      );

    try {
      // Legacy mapped/unmarked active persona.
      await postgres.query(
        `update auth.users
            set raw_app_meta_data = raw_app_meta_data - 'tcktr_demo'
              - 'demo_assignment_id' - 'demo_persona'
          where id = $1`,
        [ownerId],
      );
      const beforeLegacy = await snapshot();
      const legacySwitch = await switchViaRoute(started.jar, "owner");
      expect(legacySwitch.response.status).toBe(303);
      expect(legacySwitch.response.headers.get("location")).toBe(
        "/demo?demo=expired",
      );
      const legacyClears = legacySwitch.response.headers
        .getSetCookie()
        .join("\n");
      expect(legacyClears).toContain(`${DEMO_ASSIGNMENT_COOKIE}=;`);
      expect(legacyClears).toMatch(/tcktr-demo-auth-token=;/);
      expect(legacySwitch.jar.has("tcktr-demo-auth-token")).toBe(false);
      const afterLegacy = await snapshot();
      expect(afterLegacy.idle_expires_at.toISOString()).toBe(
        beforeLegacy.idle_expires_at.toISOString(),
      );
      expect(afterLegacy.expires_at.toISOString()).toBe(
        beforeLegacy.expires_at.toISOString(),
      );
      expect(await signInWithPassword(ownerEmail, knownPassword)).toBe(true);
      const legacyStatus = await postgres.query<{ status: string }>(
        "select private.demo_identity_status($1::uuid) as status",
        [ownerId],
      );
      expect(legacyStatus.rows[0]?.status).toBe("legacy_demo");

      // Marker disagrees with the registered owner slot (says agent).
      await restoreMarker();
      await postgres.query(
        `update auth.users
            set raw_app_meta_data = jsonb_set(
                  raw_app_meta_data,
                  '{demo_persona}',
                  '"agent"'::jsonb
                )
          where id = $1`,
        [ownerId],
      );
      const beforeMismatch = await snapshot();
      const mismatchSwitch = await switchViaRoute(started.jar, "owner");
      expect(mismatchSwitch.response.status).toBe(303);
      expect(mismatchSwitch.response.headers.get("location")).toBe(
        "/demo?demo=expired",
      );
      expect(mismatchSwitch.jar.has("tcktr-demo-auth-token")).toBe(false);
      const afterMismatch = await snapshot();
      expect(afterMismatch.idle_expires_at.toISOString()).toBe(
        beforeMismatch.idle_expires_at.toISOString(),
      );
      expect(await signInWithPassword(ownerEmail, knownPassword)).toBe(true);
      const mismatchStatus = await postgres.query<{ status: string }>(
        "select private.demo_identity_status($1::uuid) as status",
        [ownerId],
      );
      expect(mismatchStatus.rows[0]?.status).toBe("mismatch_demo");
    } finally {
      await restoreMarker();
    }
  });
});

describe("demo session revocation on switch/exit/reset", () => {
  it("revokes the old persona refresh session on switch while the new session works", async () => {
    process.env.DEMO_ENABLED = "1";
    const started = await startViaRoute("203.0.113.72");
    expect(started.response.status).toBe(303);
    const oldSession = demoSessionFromJar(started.jar);

    const swapped = await switchViaRoute(started.jar, "agent");
    expect(swapped.response.status).toBe(303);
    expect(swapped.jar.has("tcktr-demo-auth-token")).toBe(true);
    const newSession = await sessionFromJar(swapped.jar);
    expect(newSession.user?.id).not.toBeNull();
    expect(newSession.claims).not.toBeNull();
    expect(await refreshSucceeds(oldSession.refresh_token)).toBe(false);
    expect(await getUserSucceeds(oldSession.access_token)).toBe(false);
  });

  it("revokes the old refresh session on exit and reset", async () => {
    process.env.DEMO_ENABLED = "1";
    const first = await startViaRoute("203.0.113.73");
    expect(first.response.status).toBe(303);
    const exitSession = demoSessionFromJar(first.jar);
    const exited = await exitRoute(
      postRequest("/demo/api/exit", { jar: first.jar }),
    );
    expect(exited.status).toBe(303);
    expect(await refreshSucceeds(exitSession.refresh_token)).toBe(false);
    expect(await getUserSucceeds(exitSession.access_token)).toBe(false);

    const second = await startViaRoute("203.0.113.74");
    expect(second.response.status).toBe(303);
    const resetSession = demoSessionFromJar(second.jar);
    const reset = await resetRoute(
      postRequest("/demo/api/reset", {
        jar: second.jar,
        headers: { "x-forwarded-for": "203.0.113.74" },
      }),
    );
    expect(reset.status).toBe(303);
    expect(reset.headers.get("location")).not.toBe("/demo?demo=expired");
    expect(await refreshSucceeds(resetSession.refresh_token)).toBe(false);
    expect(await getUserSucceeds(resetSession.access_token)).toBe(false);
  });
});
