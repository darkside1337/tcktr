import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { invitationTokenSchema } from "./features/invitations/schemas";
import { getSupabasePublishableKey, getSupabaseUrl } from "./lib/auth/env";
import {
  applyNoStoreHeaders,
  copyCacheHeaders,
  shouldRefreshSession,
} from "./lib/auth/proxy-helpers";

export const INVITE_RETURN_COOKIE = "tcktr_invite_return";
const INVITE_RETURN_MAX_AGE = 15 * 60;
const INVITE_PATH_PREFIX = "/invite/";
const REQUEST_ID_HEADER = "x-request-id";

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

  // The not-found boundary cannot receive params, so the request path rides a
  // request header for it to pick the P-21 context exit from.
  request.headers.set("x-tcktr-pathname", pathname);

  const invitePath = inviteReturnPath(pathname);
  let response = withRequestId(NextResponse.next({ request }), requestId);

  const supabase = createServerClient(
    getSupabaseUrl(),
    getSupabasePublishableKey(),
    {
      cookieOptions: { secure: process.env.NODE_ENV === "production" },
      cookies: {
        getAll: () => request.cookies.getAll(),
        setAll: (cookiesToSet, headers) => {
          for (const { name, value } of cookiesToSet) {
            request.cookies.set(name, value);
          }

          response = withRequestId(NextResponse.next({ request }), requestId);

          for (const { name, value, options } of cookiesToSet) {
            response.cookies.set(name, value, options);
          }

          copyCacheHeaders(response.headers, headers);
        },
      },
    },
  );

  const { data } = await supabase.auth.getClaims();

  // Authenticated responses must never be statically or CDN cached, even when
  // this request did not need to rewrite a cookie.
  applyNoStoreHeaders(response.headers);

  if (invitePath) {
    // Path=/ so the cookie reaches /auth/callback; it is HttpOnly and short
    // lived because it carries the invitation through the sign-in round trip.
    response.cookies.set(INVITE_RETURN_COOKIE, invitePath, {
      httpOnly: true,
      sameSite: "lax",
      secure: process.env.NODE_ENV === "production",
      path: "/",
      maxAge: INVITE_RETURN_MAX_AGE,
    });

    if (!verifiedSubject(data?.claims)) {
      const login = withRequestId(
        NextResponse.redirect(new URL("/login", request.url)),
        requestId,
      );

      // Carry any session-refresh cookies and the no-store headers onto the
      // redirect; a replaced response must never drop them.
      for (const cookie of response.cookies.getAll()) {
        login.cookies.set(cookie);
      }
      applyNoStoreHeaders(login.headers);

      return login;
    }
  }

  return response;
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico|.*\\..*$).*)"],
};
