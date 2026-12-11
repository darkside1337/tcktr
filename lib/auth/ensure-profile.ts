import "server-only";
import { cache } from "react";
import { sql } from "drizzle-orm";
import type { User } from "@supabase/supabase-js";
import { withUserTransaction } from "../db/with-user-transaction";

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

// Keyed by primitive arguments so repeat calls in one request share the work.
const ensureProfileFor = cache(async (userId: string, displayName: string) => {
  await withUserTransaction(
    { sub: userId, claims: { sub: userId } },
    async (tx) => {
      await tx.execute(sql`select private.ensure_profile(${displayName})`);
    },
  );
});

export async function ensureProfile(user: ProfileUser): Promise<void> {
  await ensureProfileFor(user.id, displayNameForUser(user));
}
