import { randomUUID } from "node:crypto";
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { expect, test as setup } from "@playwright/test";
import { createClient } from "@supabase/supabase-js";
import { assertLocalValue } from "../lib/db/local-url";
import { e2eAuthStatePath, e2eRunDir } from "./support/run-dir";

if (existsSync(".env.test")) {
  process.loadEnvFile(".env.test");
}

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
const secretKey = process.env.SUPABASE_SECRET_KEY;

if (!supabaseUrl || !secretKey) {
  throw new Error("The local Supabase URL and secret key are required");
}

assertLocalValue("NEXT_PUBLIC_SUPABASE_URL", supabaseUrl);

const runId =
  process.env.E2E_RUN_ID ?? randomUUID().replace(/-/g, "").slice(0, 10);
const email = `e2e+${runId}@example.test`;
const password = `E2e-${randomUUID()}-aA1!`;
const runIdsDir = e2eRunDir();
const authStatePath = e2eAuthStatePath();

// Record the run id before creating anything: if user creation or sign-in
// fails, teardown can still find and remove the user by this id.
mkdirSync(runIdsDir, { recursive: true });
writeFileSync(
  join(runIdsDir, `${runId}.json`),
  `${JSON.stringify({ runId }, null, 2)}\n`,
);

setup(
  "create a confirmed test user and save the session",
  async ({ request }) => {
    const admin = createClient(supabaseUrl, secretKey, {
      auth: { autoRefreshToken: false, persistSession: false },
    });

    // A long-lived local database can hold more than one page of users, so
    // page through until this run's address is found or the list ends.
    let existing: { id: string; email?: string } | undefined;
    for (let page = 1; ; page += 1) {
      const { data, error } = await admin.auth.admin.listUsers({
        page,
        perPage: 200,
      });
      expect(error).toBeNull();

      const users = data?.users ?? [];
      existing = users.find((user) => user.email?.toLowerCase() === email);
      if (existing || users.length < 200) {
        break;
      }
    }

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

    mkdirSync(dirname(authStatePath), { recursive: true });
    await request.storageState({ path: authStatePath });
  },
);
