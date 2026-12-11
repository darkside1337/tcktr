import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { getSupabasePublishableKey, getSupabaseUrl } from "./lib/auth/env";
import {
  applyNoStoreHeaders,
  copyCacheHeaders,
  shouldRefreshSession,
} from "./lib/auth/proxy-helpers";

// Session refresh and routing hints only. This is never an authorization
// boundary: pages, actions and queries re-verify identity and membership.
export async function proxy(request: NextRequest) {
  if (!shouldRefreshSession(request.nextUrl.pathname)) {
    return NextResponse.next();
  }

  let response = NextResponse.next({ request });

  const supabase = createServerClient(
    getSupabaseUrl(),
    getSupabasePublishableKey(),
    {
      cookies: {
        getAll: () => request.cookies.getAll(),
        setAll: (cookiesToSet, headers) => {
          for (const { name, value } of cookiesToSet) {
            request.cookies.set(name, value);
          }

          response = NextResponse.next({ request });

          for (const { name, value, options } of cookiesToSet) {
            response.cookies.set(name, value, options);
          }

          copyCacheHeaders(response.headers, headers);
        },
      },
    },
  );

  await supabase.auth.getClaims();

  // Authenticated responses must never be statically or CDN cached, even when
  // this request did not need to rewrite a cookie.
  applyNoStoreHeaders(response.headers);

  return response;
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico|.*\\..*$).*)"],
};
