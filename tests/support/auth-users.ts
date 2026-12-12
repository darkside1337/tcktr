import { randomUUID } from "node:crypto";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";

// Local-only Supabase Admin API helper for the feature-operation seam. It
// creates confirmed and unconfirmed identities so P-3 can read
// `auth.users.email_confirmed_at`. It is not a Playwright fixture: callers own
// their cleanup and must delete by id, last, after the rows that reference the
// profile.
const LOCAL_HOSTS = new Set(["localhost", "127.0.0.1", "::1"]);

export type TestAuthUser = {
  id: string;
  email: string;
};

function adminClient(): SupabaseClient {
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const secretKey = process.env.SUPABASE_SECRET_KEY;

  if (!supabaseUrl || !secretKey) {
    throw new Error(
      "auth fixtures need NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SECRET_KEY; run `pnpm db:env`",
    );
  }

  const host = new URL(supabaseUrl).hostname.replace(/^\[|\]$/g, "");
  if (!LOCAL_HOSTS.has(host)) {
    throw new Error(
      `auth fixtures refuse the non-local Supabase host ${host}; these tests may never create users outside the local stack`,
    );
  }

  return createClient(supabaseUrl, secretKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
}

async function createAuthUser(
  runId: string,
  key: string,
  emailConfirmed: boolean,
): Promise<TestAuthUser> {
  const normalizedKey = key
    .toLowerCase()
    .replace(/[^a-z0-9-]+/g, "-")
    .replace(/^-+|-+$/g, "");
  const email = `e2e+${runId}-${normalizedKey}-${randomUUID().slice(0, 8)}@example.test`;

  const { data, error } = await adminClient().auth.admin.createUser({
    email,
    email_confirm: emailConfirmed,
  });

  if (error || !data.user) {
    throw new Error(
      `could not create the ${emailConfirmed ? "confirmed" : "unconfirmed"} auth user ${email}: ${error?.message}`,
    );
  }

  return { id: data.user.id, email: data.user.email ?? email };
}

export function createConfirmedAuthUser(runId: string, key: string) {
  return createAuthUser(runId, key, true);
}

export function createUnconfirmedAuthUser(runId: string, key: string) {
  return createAuthUser(runId, key, false);
}

export async function deleteAuthUser(id: string) {
  const { error } = await adminClient().auth.admin.deleteUser(id);
  if (error) {
    throw new Error(`could not delete the auth user ${id}: ${error.message}`);
  }
}
