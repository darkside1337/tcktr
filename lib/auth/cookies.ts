// Browser-safe cookie names and chunk enumeration shared by the proxy, the
// server auth factories and the demo lifecycle code.
export const REAL_AUTH_COOKIE = "tcktr-real-auth-token";
export const DEMO_AUTH_COOKIE = "tcktr-demo-auth-token";
export const MAX_AUTH_COOKIE_CHUNKS = 32;

export type AuthMode = "real" | "demo";

export type RequestCookiePair = {
  name: string;
  value: string;
};

export type AuthCookieWrite = {
  name: string;
  value: string;
  options: {
    httpOnly: boolean;
    sameSite: "lax";
    path: string;
    maxAge: number;
    expires?: Date;
    secure: boolean;
  };
};

export function authCookieNameForMode(mode: AuthMode): string {
  return mode === "real" ? REAL_AUTH_COOKIE : DEMO_AUTH_COOKIE;
}

export function secureAuthCookies(): boolean {
  return process.env.NODE_ENV === "production";
}

export function mappedLegacyAuthCookieName(
  name: string,
  legacyBase: string,
): string {
  if (name === legacyBase) return REAL_AUTH_COOKIE;
  return `${REAL_AUTH_COOKIE}${name.slice(legacyBase.length)}`;
}

// Matches @supabase/supabase-js defaultStorageKey for the legacy default
// cookie: `sb-${projectRef}-auth-token`.
export function legacyDefaultAuthCookieName(
  supabaseUrl: string | undefined = process.env.NEXT_PUBLIC_SUPABASE_URL,
): string | null {
  if (!supabaseUrl) return null;
  try {
    const hostname = new URL(supabaseUrl).hostname;
    return `sb-${hostname.split(".")[0]}-auth-token`;
  } catch {
    return null;
  }
}

// A base owns "base", chunks "base.N", the PKCE verifier "base-code-verifier"
// (+ chunks) and any flow-specific PKCE keys "base-flow-...". It never matches
// another mode's base because the two mode bases are distinct.
export function isCookieNameForBase(name: string, base: string): boolean {
  return (
    name === base || name.startsWith(`${base}.`) || name.startsWith(`${base}-`)
  );
}

export function isAuthCookieNameForMode(name: string, mode: AuthMode): boolean {
  return isCookieNameForBase(name, authCookieNameForMode(mode));
}

export function collectAuthCookieNames(
  base: string,
  existing: readonly RequestCookiePair[] = [],
): string[] {
  const names = new Set<string>();
  names.add(base);
  names.add(`${base}-code-verifier`);
  for (let index = 0; index < MAX_AUTH_COOKIE_CHUNKS; index += 1) {
    names.add(`${base}.${index}`);
    names.add(`${base}-code-verifier.${index}`);
  }
  for (const cookie of existing) {
    if (isCookieNameForBase(cookie.name, base)) {
      names.add(cookie.name);
    }
  }
  return [...names];
}

export function clearAuthCookiesForBase(
  base: string,
  existing: readonly RequestCookiePair[] = [],
  secure: boolean = secureAuthCookies(),
): AuthCookieWrite[] {
  const options = {
    httpOnly: false,
    sameSite: "lax" as const,
    path: "/",
    maxAge: 0,
    expires: new Date(0),
    secure,
  };
  return collectAuthCookieNames(base, existing).map((name) => ({
    name,
    value: "",
    options: { ...options },
  }));
}

export function clearModeAuthCookies(
  mode: AuthMode,
  existing: readonly RequestCookiePair[] = [],
  secure: boolean = secureAuthCookies(),
): AuthCookieWrite[] {
  return clearAuthCookiesForBase(authCookieNameForMode(mode), existing, secure);
}

export function clearLegacyAuthCookies(
  existing: readonly RequestCookiePair[] = [],
  secure: boolean = secureAuthCookies(),
  legacyBase: string | null = legacyDefaultAuthCookieName(),
): AuthCookieWrite[] {
  if (!legacyBase) return [];
  return clearAuthCookiesForBase(legacyBase, existing, secure);
}

// Browser-side deletion statements for legacy default cookies. Legacy cookies
// are non-HttpOnly, so document.cookie can remove the base, chunks and PKCE
// verifier names that the named real client never touches.
export function legacyCookieClearStatements(
  existingNames: readonly string[] = [],
  legacyBase: string | null = legacyDefaultAuthCookieName(),
): string[] {
  if (!legacyBase) return [];
  const pairs = existingNames.map((name) => ({ name, value: "" }));
  return collectAuthCookieNames(legacyBase, pairs).map(
    (name) =>
      `${name}=; Max-Age=0; Expires=Thu, 01 Jan 1970 00:00:00 GMT; Path=/; SameSite=Lax`,
  );
}
