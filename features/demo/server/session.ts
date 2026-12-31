import "server-only";
import { createServerClient } from "@supabase/ssr";
import type { DemoPersonaKey } from "@/features/demo/domain";
import { getSupabasePublishableKey, getSupabaseUrl } from "@/lib/auth/env";
import {
  DEMO_AUTH_COOKIE,
  isAuthCookieNameForMode,
  MAX_AUTH_COOKIE_CHUNKS,
} from "@/lib/auth/cookies";
import { demoPersonaEmail, updateDemoAuthUserPassword } from "./auth-users";
import {
  shouldUseSecureDemoCookies,
  type DemoCookieWrite,
  type RequestCookiePair,
} from "./cookies";

// Reads the access JWT from the demo auth cookie written by @supabase/ssr:
// the base cookie (or `.0`, `.1`, ... chunks) holds either a raw JSON session
// or `base64-<base64url(JSON session)>`. Malformed/missing cookies return null.
export function extractDemoAccessTokenFromCookies(
  cookies: readonly RequestCookiePair[],
): string | null {
  const pair = (name: string) => cookies.find((cookie) => cookie.name === name);
  let raw = pair(DEMO_AUTH_COOKIE)?.value ?? "";
  if (!raw) {
    const chunks: string[] = [];
    for (let index = 0; index < MAX_AUTH_COOKIE_CHUNKS; index += 1) {
      const value = pair(`${DEMO_AUTH_COOKIE}.${index}`)?.value;
      if (!value) break;
      chunks.push(value);
    }
    if (chunks.length > 0) raw = chunks.join("");
  }
  if (!raw) return null;
  let payload: string;
  try {
    const decodedUri = decodeURIComponent(raw);
    if (decodedUri !== raw) raw = decodedUri;
    payload = raw.startsWith("base64-")
      ? Buffer.from(raw.slice("base64-".length), "base64url").toString("utf8")
      : raw;
    const session = JSON.parse(payload) as { access_token?: unknown };
    return typeof session?.access_token === "string" &&
      session.access_token.length > 0
      ? session.access_token
      : null;
  } catch {
    return null;
  }
}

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
