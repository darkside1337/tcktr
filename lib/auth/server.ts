import "server-only";
import { cache } from "react";
import { cookies } from "next/headers";
import { createServerClient } from "@supabase/ssr";
import type { User } from "@supabase/supabase-js";
import { getSupabasePublishableKey, getSupabaseUrl } from "./env";
import {
  DEMO_AUTH_COOKIE,
  REAL_AUTH_COOKIE,
  authCookieNameForMode,
  clearLegacyAuthCookies,
  clearModeAuthCookies,
  isAuthCookieNameForMode,
  isCookieNameForBase,
  legacyDefaultAuthCookieName,
  type AuthCookieWrite,
  type AuthMode,
} from "./cookies";
import {
  getCurrentIdentity,
  isActiveDemoIdentity,
  isRealIdentity,
  type DemoIdentity,
} from "./identity";
import { UnauthenticatedError } from "@/lib/observability/errors";
import { logError } from "@/lib/observability/logger";
import type { VerifiedClaims } from "@/lib/db/with-user-transaction";

export type ServerCookieStore = Awaited<ReturnType<typeof cookies>>;

function secureCookies(): boolean {
  return process.env.NODE_ENV === "production";
}

function createModeServerSupabaseClient(
  cookieStore: ServerCookieStore,
  mode: AuthMode,
) {
  const name = authCookieNameForMode(mode);
  return createServerClient(getSupabaseUrl(), getSupabasePublishableKey(), {
    cookieOptions: { name, secure: secureCookies() },
    cookies: {
      getAll: () =>
        cookieStore
          .getAll()
          .filter((cookie) => isAuthCookieNameForMode(cookie.name, mode)),
      setAll: (cookiesToSet) => {
        try {
          for (const { name: cookieName, value, options } of cookiesToSet) {
            if (!isAuthCookieNameForMode(cookieName, mode)) continue;
            cookieStore.set(cookieName, value, options);
          }
        } catch {
          // Server Components cannot write cookies; proxy.ts refreshes them.
        }
      },
    },
  });
}

export function createRealServerSupabaseClient(cookieStore: ServerCookieStore) {
  return createModeServerSupabaseClient(cookieStore, "real");
}

export function createDemoServerSupabaseClient(cookieStore: ServerCookieStore) {
  return createModeServerSupabaseClient(cookieStore, "demo");
}

// Read/classification/migration only. Never used as an authorization client.
export function createLegacyServerSupabaseClient(
  cookieStore: ServerCookieStore,
) {
  const legacyBase = legacyDefaultAuthCookieName();
  return createServerClient(getSupabaseUrl(), getSupabasePublishableKey(), {
    cookieOptions: { secure: secureCookies() },
    cookies: {
      getAll: () =>
        legacyBase
          ? cookieStore
              .getAll()
              .filter((cookie) => isCookieNameForBase(cookie.name, legacyBase))
          : [],
      setAll: () => {
        // Legacy cookies are only read, cleared or migrated by the proxy.
      },
    },
  });
}

// Kept for existing real-channel callers/tests: this is the named real client,
// never the shared legacy default cookie.
export function createServerSupabaseClient(cookieStore: ServerCookieStore) {
  return createRealServerSupabaseClient(cookieStore);
}

const getRealServerSupabaseClient = cache(async () => {
  return createRealServerSupabaseClient(await cookies());
});

const getDemoServerSupabaseClient = cache(async () => {
  return createDemoServerSupabaseClient(await cookies());
});

async function readVerifiedClaims(
  supabase: Awaited<ReturnType<typeof createRealServerSupabaseClient>>,
): Promise<VerifiedClaims | null> {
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

function hasModeCookies(
  cookieStore: ServerCookieStore,
  mode: AuthMode,
): boolean {
  return cookieStore
    .getAll()
    .some((cookie) => isAuthCookieNameForMode(cookie.name, mode));
}

function hasLegacyCookies(cookieStore: ServerCookieStore): boolean {
  const legacyBase = legacyDefaultAuthCookieName();
  if (!legacyBase) return false;
  return cookieStore
    .getAll()
    .some((cookie) => isCookieNameForBase(cookie.name, legacyBase));
}

function mappedLegacyName(name: string, legacyBase: string): string {
  if (name === legacyBase) return REAL_AUTH_COOKIE;
  return `${REAL_AUTH_COOKIE}${name.slice(legacyBase.length)}`;
}

async function migrateLegacyRealCookies(
  cookieStore: ServerCookieStore,
): Promise<void> {
  const legacyBase = legacyDefaultAuthCookieName();
  if (!legacyBase) return;
  // Never overwrite a valid named real session.
  if (hasModeCookies(cookieStore, "real")) return;
  const legacyCookies = cookieStore
    .getAll()
    .filter((cookie) => isCookieNameForBase(cookie.name, legacyBase));
  const options = {
    httpOnly: false,
    sameSite: "lax" as const,
    path: "/",
    maxAge: 60 * 60 * 24 * 400,
    secure: secureCookies(),
  };
  for (const cookie of legacyCookies) {
    try {
      cookieStore.set(
        mappedLegacyName(cookie.name, legacyBase),
        cookie.value,
        options,
      );
    } catch {
      // Server Components cannot write cookies; the proxy performs migration.
    }
  }
  try {
    for (const write of clearLegacyAuthCookies(
      cookieStore.getAll(),
      secureCookies(),
      legacyBase,
    )) {
      cookieStore.set(write.name, write.value, write.options);
    }
  } catch {
    // Best effort: the proxy clears legacy cookies on the next request.
  }
}

export type RealSession =
  | {
      readonly status: "real";
      readonly claims: VerifiedClaims;
      readonly identity: DemoIdentity;
      readonly source: "real" | "legacy";
    }
  | { readonly status: "unauthenticated" }
  | {
      readonly status: "rejected";
      readonly identity: DemoIdentity;
      readonly source: "real" | "legacy";
    };

export const getRealSession = cache(async (): Promise<RealSession> => {
  const cookieStore = await cookies();

  if (hasModeCookies(cookieStore, "real")) {
    const realClient = await getRealServerSupabaseClient();
    const claims = await readVerifiedClaims(realClient);
    if (claims) {
      const identity = await getCurrentIdentity(claims);
      if (isRealIdentity(identity)) {
        return { status: "real", claims, identity, source: "real" };
      }
      return { status: "rejected", identity, source: "real" };
    }
  }

  if (!hasLegacyCookies(cookieStore)) {
    return { status: "unauthenticated" };
  }

  const legacyClient = createLegacyServerSupabaseClient(cookieStore);
  const legacyClaims = await readVerifiedClaims(legacyClient);
  if (!legacyClaims) {
    return { status: "unauthenticated" };
  }
  const identity = await getCurrentIdentity(legacyClaims);
  if (isRealIdentity(identity)) {
    await migrateLegacyRealCookies(cookieStore);
    return { status: "real", claims: legacyClaims, identity, source: "legacy" };
  }
  return { status: "rejected", identity, source: "legacy" };
});

export async function requireRealSession(): Promise<
  Extract<RealSession, { status: "real" }>
> {
  const session = await getRealSession();
  if (session.status !== "real") {
    throw new UnauthenticatedError();
  }
  return session;
}

export const getRealVerifiedClaims = cache(
  async (): Promise<VerifiedClaims | null> => {
    const session = await getRealSession();
    return session.status === "real" ? session.claims : null;
  },
);

// Existing real-channel aliases. Demo identities resolve to null here, never
// to a demo session.
export const getVerifiedClaims = getRealVerifiedClaims;

export const getRealVerifiedUser = cache(async (): Promise<User | null> => {
  const session = await getRealSession();
  if (session.status !== "real") {
    return null;
  }
  const supabase = await getRealServerSupabaseClient();
  const { data } = await supabase.auth.getUser();
  return data.user ?? null;
});

export const getVerifiedUser = getRealVerifiedUser;

export async function requireRealUser(): Promise<User> {
  const user = await getRealVerifiedUser();
  if (!user) {
    throw new UnauthenticatedError();
  }
  return user;
}

export const requireUser = requireRealUser;

export type DemoSession =
  | {
      readonly status: "active";
      readonly claims: VerifiedClaims;
      readonly identity: DemoIdentity;
    }
  | { readonly status: "unauthenticated" }
  | { readonly status: "rejected"; readonly identity: DemoIdentity | null };

export const getDemoSession = cache(async (): Promise<DemoSession> => {
  const cookieStore = await cookies();
  if (!hasModeCookies(cookieStore, "demo")) {
    return { status: "unauthenticated" };
  }
  const demoClient = await getDemoServerSupabaseClient();
  const claims = await readVerifiedClaims(demoClient);
  if (!claims) {
    return { status: "unauthenticated" };
  }
  const identity = await getCurrentIdentity(claims);
  if (isActiveDemoIdentity(identity)) {
    return { status: "active", claims, identity };
  }
  return { status: "rejected", identity };
});

export const getDemoVerifiedClaims = cache(
  async (): Promise<VerifiedClaims | null> => {
    const session = await getDemoSession();
    return session.status === "active" ? session.claims : null;
  },
);

export const getDemoVerifiedUser = cache(async (): Promise<User | null> => {
  const session = await getDemoSession();
  if (session.status !== "active") {
    return null;
  }
  const supabase = await getDemoServerSupabaseClient();
  const { data } = await supabase.auth.getUser();
  return data.user ?? null;
});

export async function requireDemoSession(): Promise<
  Extract<DemoSession, { status: "active" }>
> {
  const session = await getDemoSession();
  if (session.status !== "active") {
    throw new UnauthenticatedError();
  }
  return session;
}

// Best-effort server session clear used after account deletion commits. A
// sign-out failure must never block the deletion success redirect.
export async function signOutCurrentSession(): Promise<void> {
  let cookieStore: ServerCookieStore | null = null;
  try {
    cookieStore = await cookies();
    const supabase = createRealServerSupabaseClient(cookieStore);
    await supabase.auth.signOut();
  } catch (error) {
    // Intentionally swallowed: the caller still lands on the deleted notice.
    await logError("auth.session.sign_out.failed", error);
  }
  // Clear both the named real namespace and any legacy default cookie
  // (base, chunks and verifier) so a signed-out session cannot be
  // re-migrated from a lingering legacy cookie.
  try {
    cookieStore ??= await cookies();
    const existing = cookieStore.getAll();
    for (const write of [
      ...clearModeAuthCookies("real", existing, secureCookies()),
      ...clearLegacyAuthCookies(existing, secureCookies()),
    ]) {
      cookieStore.set(write.name, write.value, write.options);
    }
  } catch {
    // Best effort: the sign-out still resolves so account deletion succeeds.
  }
}

export { DEMO_AUTH_COOKIE, REAL_AUTH_COOKIE, type AuthCookieWrite };
