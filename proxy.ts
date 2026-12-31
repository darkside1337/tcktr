import { createServerClient, type CookieOptions } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { invitationTokenSchema } from "./features/invitations/schemas";
import { getSupabasePublishableKey, getSupabaseUrl } from "./lib/auth/env";
import {
  REAL_AUTH_COOKIE,
  authCookieNameForMode,
  clearLegacyAuthCookies,
  clearModeAuthCookies,
  isAuthCookieNameForMode,
  isCookieNameForBase,
  legacyDefaultAuthCookieName,
  type AuthMode,
} from "./lib/auth/cookies";
import {
  classifyCurrentIdentity,
  isActiveDemoIdentity,
  isRealIdentity,
} from "./lib/auth/identity";
import {
  applyNoStoreHeaders,
  copyCacheHeaders,
  shouldRefreshSession,
} from "./lib/auth/proxy-helpers";

export const INVITE_RETURN_COOKIE = "tcktr_invite_return";
const INVITE_RETURN_MAX_AGE = 15 * 60;
const INVITE_PATH_PREFIX = "/invite/";
const REQUEST_ID_HEADER = "x-request-id";

type StoredCookie = {
  name: string;
  value: string;
  options: CookieOptions;
};

function withRequestId(
  response: NextResponse,
  requestId: string,
): NextResponse {
  response.headers.set(REQUEST_ID_HEADER, requestId);
  return response;
}

// One token-shape rule for the proxy and the callback: a same-origin
// controller path on /invite/<token>, where the token passes the schema the
// actions use. Anything else is refused, so a cookie can never become an open
// redirect or carry a malformed token.
export function inviteReturnPath(
  pathname: string | null | undefined,
): string | null {
  if (!pathname || !pathname.startsWith(INVITE_PATH_PREFIX)) {
    return null;
  }

  const token = pathname.slice(INVITE_PATH_PREFIX.length);
  if (token.includes("/")) {
    return null;
  }

  return invitationTokenSchema.safeParse(token).success ? pathname : null;
}

function verifiedSubject(claims: unknown): boolean {
  if (typeof claims !== "object" || claims === null) {
    return false;
  }

  const sub = (claims as { sub?: unknown }).sub;
  return typeof sub === "string" && sub !== "";
}

function isDemoNamespace(pathname: string): boolean {
  return pathname === "/demo" || pathname.startsWith("/demo/");
}

function isCronRoute(pathname: string): boolean {
  return pathname.startsWith("/api/cron/");
}

function demoEnabled(): boolean {
  return process.env.DEMO_ENABLED === "1";
}

function secureCookies(): boolean {
  return process.env.NODE_ENV === "production";
}

function mappedLegacyName(name: string, legacyBase: string): string {
  if (name === legacyBase) return REAL_AUTH_COOKIE;
  return `${REAL_AUTH_COOKIE}${name.slice(legacyBase.length)}`;
}

// Session refresh and routing hints only. This is never an authorization
// boundary: pages, actions and queries re-verify identity and membership.
export async function proxy(request: NextRequest) {
  const pathname = request.nextUrl.pathname;
  // Fresh per request; overwrite any caller-supplied value so logs cannot be
  // joined under an attacker-chosen correlation id.
  const requestId = crypto.randomUUID();
  request.headers.set(REQUEST_ID_HEADER, requestId);

  if (!shouldRefreshSession(pathname)) {
    return withRequestId(NextResponse.next({ request }), requestId);
  }

  if (isCronRoute(pathname)) {
    // Internal service-owned cron routes authenticate with their own bearer
    // secret and never touch browser session cookies.
    return withRequestId(NextResponse.next({ request }), requestId);
  }

  // The not-found boundary cannot receive params, so the request path rides a
  // request header for it to pick the P-21 context exit from.
  request.headers.set("x-tcktr-pathname", pathname);

  const invitePath = inviteReturnPath(pathname);
  const responseCookies = new Map<string, StoredCookie>();
  let response = withRequestId(NextResponse.next({ request }), requestId);
  let cacheHeaders: Record<string, string> = {};

  function rebuildResponse() {
    response = withRequestId(NextResponse.next({ request }), requestId);
    for (const cookie of responseCookies.values()) {
      response.cookies.set(cookie.name, cookie.value, cookie.options);
    }
    if (Object.keys(cacheHeaders).length > 0) {
      copyCacheHeaders(response.headers, cacheHeaders);
    }
  }

  function applyCookie(name: string, value: string, options: CookieOptions) {
    if (options.maxAge === 0 || value === "") {
      request.cookies.delete(name);
      responseCookies.set(name, { name, value: "", options });
    } else {
      request.cookies.set(name, value);
      responseCookies.set(name, { name, value, options });
    }
    rebuildResponse();
  }

  function applySetAll(
    cookiesToSet: ReadonlyArray<StoredCookie>,
    headers?: Record<string, string>,
  ) {
    for (const cookie of cookiesToSet) {
      if (cookie.options?.maxAge === 0 || cookie.value === "") {
        request.cookies.delete(cookie.name);
      } else {
        request.cookies.set(cookie.name, cookie.value);
      }
      responseCookies.set(cookie.name, {
        ...cookie,
        options: cookie.options ?? {},
      });
    }
    if (headers) {
      cacheHeaders = { ...cacheHeaders, ...headers };
    }
    rebuildResponse();
  }

  function finalize(target: NextResponse): NextResponse {
    for (const cookie of responseCookies.values()) {
      target.cookies.set(cookie.name, cookie.value, cookie.options);
    }
    if (Object.keys(cacheHeaders).length > 0) {
      copyCacheHeaders(target.headers, cacheHeaders);
    }
    applyNoStoreHeaders(target.headers);
    return withRequestId(target, requestId);
  }

  function createModeClient(mode: AuthMode) {
    const name = authCookieNameForMode(mode);
    return createServerClient(getSupabaseUrl(), getSupabasePublishableKey(), {
      cookieOptions: { name, secure: secureCookies() },
      cookies: {
        getAll: () =>
          request.cookies
            .getAll()
            .filter((cookie) => isAuthCookieNameForMode(cookie.name, mode)),
        setAll: (cookiesToSet, headers) => {
          applySetAll(
            cookiesToSet.filter((cookie) =>
              isAuthCookieNameForMode(cookie.name, mode),
            ),
            headers,
          );
        },
      },
    });
  }

  function readLegacyClaims(
    onRefresh?: (cookies: readonly StoredCookie[]) => void,
  ) {
    const legacyBase = legacyDefaultAuthCookieName();
    if (!legacyBase) return null;
    return createServerClient(getSupabaseUrl(), getSupabasePublishableKey(), {
      cookieOptions: { secure: secureCookies() },
      cookies: {
        getAll: () =>
          request.cookies
            .getAll()
            .filter((cookie) => isCookieNameForBase(cookie.name, legacyBase)),
        setAll: (cookiesToSet) => {
          // Legacy cookies are only cleared or migrated here; capture a
          // refresh so migrated named cookies receive the rotated tokens.
          onRefresh?.(cookiesToSet);
        },
      },
    });
  }

  // Legacy default cookie handling: classify positively through the DB and
  // clear only the identified legacy demo cookie, or migrate a real legacy
  // session to the named real cookie without overwriting an existing one.
  // On /demo* real cookies are never migrated, written or cleared.
  const legacyBase = legacyDefaultAuthCookieName();
  const legacyCookies = legacyBase
    ? request.cookies
        .getAll()
        .filter((cookie) => isCookieNameForBase(cookie.name, legacyBase))
    : [];
  if (legacyBase && legacyCookies.length > 0) {
    const refreshedLegacy = new Map<string, StoredCookie>();
    const legacyClient = readLegacyClaims((cookiesToSet) => {
      for (const cookie of cookiesToSet) {
        if (isCookieNameForBase(cookie.name, legacyBase)) {
          refreshedLegacy.set(cookie.name, {
            name: cookie.name,
            value: cookie.value,
            options: cookie.options ?? {},
          });
        }
      }
    });
    const { data } = legacyClient
      ? await legacyClient.auth.getClaims()
      : { data: null };
    const legacyClaims = data?.claims;
    if (
      legacyClaims &&
      verifiedSubject(legacyClaims) &&
      typeof legacyClaims.sub === "string"
    ) {
      const typedClaims = {
        sub: legacyClaims.sub,
        claims: Object.fromEntries(Object.entries(legacyClaims)),
      };
      const identity = await classifyCurrentIdentity(typedClaims);
      const hasNamedReal = request.cookies
        .getAll()
        .some((cookie) => isAuthCookieNameForMode(cookie.name, "real"));
      if (isRealIdentity(identity)) {
        if (!isDemoNamespace(pathname)) {
          if (!hasNamedReal) {
            const migrationOptions: CookieOptions = {
              httpOnly: false,
              sameSite: "lax",
              path: "/",
              maxAge: 60 * 60 * 24 * 400,
              secure: secureCookies(),
            };
            const source: readonly StoredCookie[] =
              refreshedLegacy.size > 0
                ? [...refreshedLegacy.values()]
                : legacyCookies.map((cookie) => ({
                    name: cookie.name,
                    value: cookie.value,
                    options: {},
                  }));
            for (const cookie of source) {
              const mappedName = mappedLegacyName(cookie.name, legacyBase);
              const cleared = cookie.options.maxAge === 0;
              applyCookie(
                mappedName,
                cleared ? "" : cookie.value,
                cleared
                  ? {
                      httpOnly: false,
                      sameSite: "lax",
                      path: "/",
                      maxAge: 0,
                      expires: new Date(0),
                      secure: secureCookies(),
                    }
                  : migrationOptions,
              );
            }
          }
          // The named real cookie is now authoritative; remove legacy
          // base/chunks/verifier so a stale legacy session cannot resurrect
          // after sign-out or be re-migrated later.
          for (const write of clearLegacyAuthCookies(
            request.cookies.getAll(),
            secureCookies(),
            legacyBase,
          )) {
            applyCookie(write.name, write.value, write.options);
          }
        }
      } else {
        // Positively identified legacy demo identity: clear only legacy
        // base/chunks/verifier names, never named real or demo cookies.
        const clears = clearLegacyAuthCookies(
          request.cookies.getAll(),
          secureCookies(),
          legacyBase,
        );
        for (const write of clears) {
          applyCookie(write.name, write.value, write.options);
        }
        if (isDemoNamespace(pathname) || pathname === "/") {
          // Demo routes continue with demo logic; root treats as visitor.
        } else if (hasNamedReal) {
          // A valid named real session coexists with the stale legacy cookie;
          // continue normal real route logic instead of poisoning it.
        } else if (pathname.startsWith("/api/")) {
          return finalize(
            NextResponse.json(
              { error: "demo_session_expired" },
              { status: 401 },
            ),
          );
        } else {
          const location = demoEnabled()
            ? "/demo?demo=expired"
            : "/login?reason=session-expired";
          return finalize(
            NextResponse.redirect(new URL(location, request.url)),
          );
        }
      }
    }
  }

  if (isDemoNamespace(pathname)) {
    // Demo routes refresh only the demo-named cookie. The real cookie is never
    // read or written here.
    const hasDemoAuthCookie = request.cookies
      .getAll()
      .some((cookie) => isAuthCookieNameForMode(cookie.name, "demo"));
    const demoClient = createModeClient("demo");
    const { data: demoData } = await demoClient.auth.getClaims();
    let activeDemo = false;
    const demoClaims = demoData?.claims;
    if (
      hasDemoAuthCookie &&
      demoClaims &&
      verifiedSubject(demoClaims) &&
      typeof demoClaims.sub === "string"
    ) {
      const identity = await classifyCurrentIdentity({
        sub: demoClaims.sub,
        claims: Object.fromEntries(Object.entries(demoClaims)),
      });
      activeDemo = isActiveDemoIdentity(identity);
    }
    if (hasDemoAuthCookie && !activeDemo) {
      for (const write of clearModeAuthCookies(
        "demo",
        request.cookies.getAll(),
        secureCookies(),
      )) {
        applyCookie(write.name, write.value, write.options);
      }
    }
    // Keep the assignment/tour cookies so the server guard can resolve and
    // retire/purge an expired assignment before the user explicitly exits.
    return finalize(response);
  }

  // Real routes refresh only the real-named cookie (including legacy real
  // sessions migrated above). The demo cookie is ignored.
  const realClient = createModeClient("real");
  const { data } = await realClient.auth.getClaims();

  if (invitePath) {
    // Path=/ so the cookie reaches /auth/callback; it is HttpOnly and short
    // lived because it carries the invitation through the sign-in round trip.
    applyCookie(INVITE_RETURN_COOKIE, invitePath, {
      httpOnly: true,
      sameSite: "lax",
      secure: secureCookies(),
      path: "/",
      maxAge: INVITE_RETURN_MAX_AGE,
    });

    if (!verifiedSubject(data?.claims)) {
      return finalize(NextResponse.redirect(new URL("/login", request.url)));
    }
  }

  return finalize(response);
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico|.*\\..*$).*)"],
};
