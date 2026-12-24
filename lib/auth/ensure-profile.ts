import "server-only";
import { cache } from "react";
import { sql } from "drizzle-orm";
import type { User } from "@supabase/supabase-js";
import { withUserTransaction } from "@/lib/db/with-user-transaction";
import { ProfileDeletedError } from "@/lib/observability/errors";

// Only the fields profile provisioning needs. A Supabase User satisfies it.
export type ProfileUser = Pick<User, "id" | "email" | "user_metadata">;

export function displayNameForUser(user: ProfileUser): string {
  const fullName = user.user_metadata?.full_name;
  if (typeof fullName === "string" && fullName.trim() !== "") {
    return fullName.trim();
  }

  const localPart = user.email?.split("@")[0]?.trim();
  if (localPart) {
    return localPart;
  }

  return "User";
}

// Drizzle wraps driver failures, so the SQLSTATE lives on the cause chain.
function postgresErrorInfo(error: unknown): { code?: string; message: string } {
  let current: unknown = error;
  for (let depth = 0; depth < 5 && current; depth += 1) {
    if (typeof current === "object" && current !== null) {
      const record = current as { code?: unknown; message?: unknown };
      const code = typeof record.code === "string" ? record.code : undefined;
      const message = typeof record.message === "string" ? record.message : "";
      if (code) {
        return { code, message };
      }
    }
    current = current instanceof Error ? current.cause : undefined;
  }
  return {
    code: undefined,
    message: error instanceof Error ? error.message : "",
  };
}

// Keyed by primitive arguments so repeat calls in one request share the work.
const ensureProfileFor = cache(async (userId: string, displayName: string) => {
  try {
    await withUserTransaction(
      { sub: userId, claims: { sub: userId } },
      async (tx) => {
        await tx.execute(sql`select private.ensure_profile(${displayName})`);
      },
    );
  } catch (error) {
    // P-1's definer raises profile_deleted for an anonymised profile.
    const pg = postgresErrorInfo(error);
    if (pg.code === "42501" && pg.message.includes("profile_deleted")) {
      throw new ProfileDeletedError();
    }
    throw error;
  }
});

export async function ensureProfile(user: ProfileUser): Promise<void> {
  await ensureProfileFor(user.id, displayNameForUser(user));
}
