import { randomUUID } from "node:crypto";
import { existsSync, mkdirSync } from "node:fs";
import { expect, test as setup } from "@playwright/test";
import { createClient } from "@supabase/supabase-js";

if (existsSync(".env.test")) {
  process.loadEnvFile(".env.test");
}

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
const secretKey = process.env.SUPABASE_SECRET_KEY;

if (!supabaseUrl || !secretKey) {
  throw new Error("The local Supabase URL and secret key are required");
}

const host = new URL(supabaseUrl).hostname;
if (!["localhost", "127.0.0.1", "::1"].includes(host)) {
  throw new Error("E2E must run against the local Supabase stack");
}

const runId =
  process.env.E2E_RUN_ID ?? randomUUID().replace(/-/g, "").slice(0, 10);
const email = `e2e+${runId}@example.test`;
const password = `E2e-${randomUUID()}-aA1!`;

setup(
  "create a confirmed test user and save the session",
  async ({ request }) => {
    const admin = createClient(supabaseUrl, secretKey, {
      auth: { autoRefreshToken: false, persistSession: false },
    });

    const { data: listed, error: listError } = await admin.auth.admin.listUsers(
      {
        page: 1,
        perPage: 200,
      },
    );
    expect(listError).toBeNull();

    const existing = listed.users.find(
      (user) => user.email?.toLowerCase() === email,
    );

    if (existing) {
      const { error } = await admin.auth.admin.updateUserById(existing.id, {
        password,
        email_confirm: true,
      });
      expect(error).toBeNull();
    } else {
      const { error } = await admin.auth.admin.createUser({
        email,
        password,
        email_confirm: true,
      });
      expect(error).toBeNull();
    }

    const response = await request.post("/api/test/session", {
      data: { email, password },
    });
    expect(response.ok()).toBeTruthy();

    mkdirSync("test-results", { recursive: true });
    await request.storageState({ path: "test-results/auth.json" });
  },
);
