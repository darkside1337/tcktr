import "server-only";
import { cache } from "react";
import { cookies } from "next/headers";
import { createServerClient } from "@supabase/ssr";
import type { User } from "@supabase/supabase-js";
import { getSupabasePublishableKey, getSupabaseUrl } from "./env";
import { UnauthenticatedError } from "@/lib/observability/errors";
import { logError } from "@/lib/observability/logger";
import type { VerifiedClaims } from "@/lib/db/with-user-transaction";

export type ServerCookieStore = Awaited<ReturnType<typeof cookies>>;

export function createServerSupabaseClient(cookieStore: ServerCookieStore) {
  return createServerClient(getSupabaseUrl(), getSupabasePublishableKey(), {
    cookieOptions: { secure: process.env.NODE_ENV === "production" },
    cookies: {
      getAll: () => cookieStore.getAll(),
      setAll: (cookiesToSet) => {
        try {
          for (const { name, value, options } of cookiesToSet) {
            cookieStore.set(name, value, options);
          }
        } catch {
          // Server Components cannot write cookies; proxy.ts refreshes them.
        }
      },
    },
  });
}

// One client per request: never share it across requests.
const getServerSupabaseClient = cache(async () => {
  return createServerSupabaseClient(await cookies());
});

export const getVerifiedClaims = cache(
  async (): Promise<VerifiedClaims | null> => {
    const supabase = await getServerSupabaseClient();
    const { data } = await supabase.auth.getClaims();
    const claims = data?.claims;

    if (!claims || typeof claims.sub !== "string" || claims.sub === "") {
      return null;
    }

    return {
      sub: claims.sub,
      claims: Object.fromEntries(Object.entries(claims)),
    };
  },
);

export const getVerifiedUser = cache(async (): Promise<User | null> => {
  const supabase = await getServerSupabaseClient();
  const { data } = await supabase.auth.getUser();
  return data.user ?? null;
});

export async function requireUser(): Promise<User> {
  const user = await getVerifiedUser();
  if (!user) {
    throw new UnauthenticatedError();
  }
  return user;
}

// Best-effort server session clear used after account deletion commits. A
// sign-out failure must never block the deletion success redirect.
export async function signOutCurrentSession(): Promise<void> {
  try {
    const supabase = await getServerSupabaseClient();
    await supabase.auth.signOut();
  } catch (error) {
    // Intentionally swallowed: the caller still lands on the deleted notice.
    await logError("auth.session.sign_out.failed", error);
  }
}
