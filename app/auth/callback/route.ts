import type { NextRequest } from "next/server";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { resolveNextPath } from "@/features/auth/components/login-view";
import { createRealServerSupabaseClient } from "@/lib/auth/server";
import { clearModeAuthCookies } from "@/lib/auth/cookies";
import { classifyCurrentIdentity, isRealIdentity } from "@/lib/auth/identity";
import { INVITE_RETURN_COOKIE, inviteReturnPath } from "@/proxy";

export const dynamic = "force-dynamic";

function loginPath(reason: string, next?: string) {
  const params = new URLSearchParams({ reason });
  if (next) {
    params.set("next", next);
  }
  return `/login?${params.toString()}`;
}

function secureCookies(): boolean {
  return process.env.NODE_ENV === "production";
}

export async function GET(request: NextRequest) {
  const url = new URL(request.url);
  const code = url.searchParams.get("code");
  const error = url.searchParams.get("error");
  const next = resolveNextPath(url.searchParams.get("next"));

  if (error === "access_denied") {
    redirect(loginPath("cancelled", next));
  }

  if (error || !code) {
    redirect(loginPath("provider-error", next));
  }

  const cookieStore = await cookies();
  // Real OAuth exchange only ever reads/writes the named real cookie.
  const supabase = createRealServerSupabaseClient(cookieStore);
  const { error: exchangeError } =
    await supabase.auth.exchangeCodeForSession(code);

  if (exchangeError) {
    redirect(
      loginPath(
        exchangeError.status === 429 ? "rate-limited" : "provider-error",
        next,
      ),
    );
  }

  // Never establish real authentication for a demo/legacy/mismatched
  // identity: classify through the authoritative DB helper and clear only the
  // real namespace cookies on rejection.
  let realIdentity = false;
  try {
    const { data } = await supabase.auth.getClaims();
    const raw = data?.claims;
    if (raw && typeof raw.sub === "string" && raw.sub !== "") {
      const identity = await classifyCurrentIdentity({
        sub: raw.sub,
        claims: Object.fromEntries(Object.entries(raw)),
      });
      realIdentity = isRealIdentity(identity);
    }
  } catch {
    realIdentity = false;
  }
  if (!realIdentity) {
    try {
      await supabase.auth.signOut();
    } catch {
      // Best effort: cookies are cleared below regardless.
    }
    for (const write of clearModeAuthCookies(
      "real",
      cookieStore.getAll(),
      secureCookies(),
    )) {
      cookieStore.set(write.name, write.value, write.options);
    }
    cookieStore.delete(INVITE_RETURN_COOKIE);
    redirect(loginPath("session-expired", next));
  }

  // The invite-return cookie is consumed only after the session exists. It is
  // a same-origin /invite/[token] pathname with a valid token shape; anything
  // else keeps the existing next or organisations behaviour.
  const invitePath = inviteReturnPath(
    cookieStore.get(INVITE_RETURN_COOKIE)?.value,
  );
  cookieStore.delete(INVITE_RETURN_COOKIE);

  redirect(invitePath ?? next ?? "/organisations");
}
