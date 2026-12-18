import "server-only";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";

function requiredEnv(name: string): string {
  const value = process.env[name];
  if (!value) {
    throw new Error(`${name} is not set; account deletion cannot run`);
  }
  return value;
}

// Server-only secret client: used only for auth identity deletion, never for
// domain-table queries.
function authAdminClient(): SupabaseClient {
  const url = requiredEnv("NEXT_PUBLIC_SUPABASE_URL");
  const key = requiredEnv("SUPABASE_SECRET_KEY");
  return createClient(url, key, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
}

function isUserNotFoundError(
  error: {
    status?: number;
    statusCode?: string | number;
    message?: string;
  } | null,
): boolean {
  if (!error) return false;
  const status = Number(error.status ?? error.statusCode);
  if (status === 404) return true;
  return /not found|does not exist|no such user|user_not_found/i.test(
    error.message ?? "",
  );
}

// Server-only: reads NEXT_PUBLIC_SUPABASE_URL + SUPABASE_SECRET_KEY, never queries domain tables.
export async function deleteAuthUser(userId: string): Promise<void> {
  const admin = authAdminClient();
  const result = await admin.auth.admin.deleteUser(userId);
  if (!result.error) {
    return;
  }
  if (isUserNotFoundError(result.error)) {
    return;
  }
  throw new Error(
    `Could not delete auth user: ${result.error.message ?? "unknown error"}`,
  );
}
