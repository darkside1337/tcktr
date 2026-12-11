import "server-only";
import { cache } from "react";
import { cookies } from "next/headers";
import { createServerClient } from "@supabase/ssr";
import type { User } from "@supabase/supabase-js";
import { getSupabasePublishableKey, getSupabaseUrl } from "./env";
import { UnauthenticatedError } from "../observability/errors";
import type { VerifiedClaims } from "../db/with-user-transaction";

export type ServerCookieStore = Awaited<ReturnType<typeof cookies>>;

export function createServerSupabaseClient(cookieStore: ServerCookieStore) {
  return createServerClient(getSupabaseUrl(), getSupabasePublishableKey(), {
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

export async function getVerifiedClaims(): Promise<VerifiedClaims | null> {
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
}

export async function getVerifiedUser(): Promise<User | null> {
  const supabase = await getServerSupabaseClient();
  const { data } = await supabase.auth.getUser();
  return data.user ?? null;
}

export async function requireUser(): Promise<User> {
  const user = await getVerifiedUser();
  if (!user) {
    throw new UnauthenticatedError();
  }
  return user;
}

export async function requireVerifiedUser(): Promise<VerifiedClaims> {
  const claims = await getVerifiedClaims();
  if (!claims) {
    throw new UnauthenticatedError();
  }
  return claims;
}
