import type { NextRequest } from "next/server";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { resolveNextPath } from "../../../features/auth/components/login-view";
import { createServerSupabaseClient } from "../../../lib/auth/server";
import { INVITE_RETURN_COOKIE, inviteReturnPath } from "../../../proxy";

export const dynamic = "force-dynamic";

function loginPath(reason: string, next?: string) {
  const params = new URLSearchParams({ reason });
  if (next) {
    params.set("next", next);
  }
  return `/login?${params.toString()}`;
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
  const supabase = createServerSupabaseClient(cookieStore);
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

  // The invite-return cookie is consumed only after the session exists. It is
  // a same-origin /invite/[token] pathname with a valid token shape; anything
  // else keeps the existing next or organisations behaviour.
  const invitePath = inviteReturnPath(
    cookieStore.get(INVITE_RETURN_COOKIE)?.value,
  );
  cookieStore.delete(INVITE_RETURN_COOKIE);

  redirect(invitePath ?? next ?? "/organisations");
}
