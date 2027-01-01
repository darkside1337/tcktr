import { createClient } from "@supabase/supabase-js";
import pg from "pg";
import { afterAll, describe, expect, it } from "vitest";
import {
  createIntegrationAdminClient,
  createIntegrationRun,
} from "@/tests/support/integration-run";
import { requiredEnv } from "@/tests/support/env";
import { expiredLocalJwt } from "@/tests/support/local-supabase";
import {
  demoPersonaEmail,
  updateDemoAuthUserPassword,
} from "@/features/demo/server/auth-users";
import { purgeDemoAssignment } from "@/features/demo/server/purge";
import { seedActiveDemoAssignment } from "./demo-fixtures";

const run = createIntegrationRun("session-refresh");
createIntegrationAdminClient();
const supabaseUrl = requiredEnv("NEXT_PUBLIC_SUPABASE_URL");
const publishableKey = requiredEnv("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY");

let demoAssignmentId: string | null = null;

async function authStatus(path: string, token: string): Promise<number> {
  const response = await fetch(`${supabaseUrl}${path}`, {
    headers: {
      apikey: publishableKey,
      Authorization: `Bearer ${token}`,
    },
  });
  return response.status;
}

async function restStatus(path: string, token: string): Promise<number> {
  const response = await fetch(`${supabaseUrl}/rest/v1${path}`, {
    headers: {
      apikey: publishableKey,
      Authorization: `Bearer ${token}`,
    },
  });
  return response.status;
}

describe("real local Supabase Auth token rotation and expiry", () => {
  it("rotates refresh tokens for real and demo sessions and rejects expired tokens", async () => {
    const real = await run.createAuthenticatedUser({ key: "refresh-real" });
    const realSession = await real.client.auth.getSession();
    const realRefresh = realSession.data.session?.refresh_token;
    const realAccess = realSession.data.session?.access_token;
    expect(realRefresh).toBeTruthy();
    expect(realAccess).toBeTruthy();

    const refreshed = await real.client.auth.refreshSession({
      refresh_token: realRefresh!,
    });
    expect(refreshed.error).toBeNull();
    const newRealAccess = refreshed.data.session?.access_token;
    const newRealRefresh = refreshed.data.session?.refresh_token;
    expect(newRealAccess).toBeTruthy();
    expect(newRealRefresh).toBeTruthy();
    expect(newRealAccess).not.toBe(realAccess);
    expect(newRealRefresh).not.toBe(realRefresh);

    const rotatedClient = createClient(supabaseUrl, publishableKey, {
      auth: { autoRefreshToken: false, persistSession: false },
    });
    const claim = await rotatedClient.auth.getClaims(newRealAccess!);
    expect(claim.error).toBeNull();
    expect(claim.data?.claims?.sub).toBe(real.id);

    const demo = await seedActiveDemoAssignment(run, "refresh-demo");
    demoAssignmentId = demo.assignmentId;
    const demoPassword = await updateDemoAuthUserPassword(demo.customer.id);
    const demoClient = createClient(supabaseUrl, publishableKey, {
      auth: { autoRefreshToken: false, persistSession: false },
    });
    const demoSignIn = await demoClient.auth.signInWithPassword({
      email: demoPersonaEmail(demo.assignmentId, "customer"),
      password: demoPassword,
    });
    expect(demoSignIn.error).toBeNull();
    const demoOldAccess = demoSignIn.data.session?.access_token;
    const demoOldRefresh = demoSignIn.data.session?.refresh_token;
    expect(demoOldAccess).toBeTruthy();
    expect(demoOldRefresh).toBeTruthy();

    const demoRefreshed = await demoClient.auth.refreshSession({
      refresh_token: demoOldRefresh!,
    });
    expect(demoRefreshed.error).toBeNull();
    const demoNewAccess = demoRefreshed.data.session?.access_token;
    const demoNewRefresh = demoRefreshed.data.session?.refresh_token;
    expect(demoNewAccess).not.toBe(demoOldAccess);
    expect(demoNewRefresh).not.toBe(demoOldRefresh);
    const demoClaims = await demoClient.auth.getClaims(demoNewAccess!);
    expect(demoClaims.error).toBeNull();
    expect(demoClaims.data?.claims?.sub).toBe(demo.customer.id);

    // Expired tokens are rejected by both Auth and PostgREST for real and demo
    // subjects; invalid tokens fail the same way.
    const expiredReal = expiredLocalJwt(real.id, real.email);
    const expiredDemo = expiredLocalJwt(
      demo.customer.id,
      "demo-expired@example.test",
    );
    for (const token of [expiredReal, expiredDemo, "not.a.jwt"]) {
      const auth = await authStatus("/auth/v1/user", token);
      expect([401, 403]).toContain(auth);
      const rest = await restStatus("/notifications?select=id&limit=1", token);
      expect(rest).toBe(401);
    }
  });
});

afterAll(async () => {
  if (demoAssignmentId) {
    const postgres = new pg.Client({
      connectionString: requiredEnv("DIRECT_DATABASE_URL"),
    });
    await postgres.connect();
    try {
      try {
        await purgeDemoAssignment(demoAssignmentId);
      } catch {
        // Best-effort fixture cleanup; still remove the registry row below.
      }
      await postgres.query(
        "delete from private.demo_assignments where id = $1",
        [demoAssignmentId],
      );
    } finally {
      await postgres.end();
    }
  }
  await run.cleanup();
});
