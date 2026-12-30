import "server-only";
import { createServerClient } from "@supabase/ssr";
import type { DemoPersonaKey } from "@/features/demo/domain";
import { getSupabasePublishableKey, getSupabaseUrl } from "@/lib/auth/env";
import { DEMO_AUTH_COOKIE, isAuthCookieNameForMode } from "@/lib/auth/cookies";
import { demoPersonaEmail, updateDemoAuthUserPassword } from "./auth-users";
import {
  shouldUseSecureDemoCookies,
  type DemoCookieWrite,
  type RequestCookiePair,
} from "./cookies";

export async function mintDemoPersonaSession(input: {
  assignmentId: string;
  persona: DemoPersonaKey;
  userId: string;
  existingCookies?: readonly RequestCookiePair[];
}): Promise<DemoCookieWrite[]> {
  const email = demoPersonaEmail(input.assignmentId, input.persona);
  const password = await updateDemoAuthUserPassword(input.userId);
  const existing = (input.existingCookies ?? [])
    .filter((cookie) => isAuthCookieNameForMode(cookie.name, "demo"))
    .map(({ name, value }) => ({ name, value }));
  const writes = new Map<string, DemoCookieWrite>();

  const supabase = createServerClient(
    getSupabaseUrl(),
    getSupabasePublishableKey(),
    {
      cookieOptions: {
        name: DEMO_AUTH_COOKIE,
        secure: shouldUseSecureDemoCookies(),
      },
      cookies: {
        getAll: () => existing,
        setAll: (cookiesToSet) => {
          for (const { name, value, options } of cookiesToSet) {
            if (!isAuthCookieNameForMode(name, "demo")) continue;
            writes.set(name, { name, value, options });
          }
        },
      },
    },
  );

  const { data, error } = await supabase.auth.signInWithPassword({
    email,
    password,
  });
  if (error || !data.session) {
    throw new Error("Could not mint a demo session");
  }
  const result = [...writes.values()];
  if (result.length === 0) {
    throw new Error("Could not mint a demo session cookie");
  }
  return result;
}
