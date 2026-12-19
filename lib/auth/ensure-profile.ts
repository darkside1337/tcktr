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
function postgresErrorCode(error: unknown): string | undefined {
  let current: unknown = error;
  for (let depth = 0; depth < 5 && current; depth += 1) {
    if (typeof current === "object" && current !== null && "code" in current) {
      const code = (current as { code?: unknown }).code;
      if (typeof code === "string") {
        return code;
      }
    }
    current = current instanceof Error ? current.cause : undefined;
  }
  return undefined;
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
    if (postgresErrorCode(error) === "42501") {
      throw new ProfileDeletedError();
    }
    throw error;
  }
});

export async function ensureProfile(user: ProfileUser): Promise<void> {
  await ensureProfileFor(user.id, displayNameForUser(user));
}
