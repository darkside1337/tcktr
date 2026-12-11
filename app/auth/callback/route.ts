import type { NextRequest } from "next/server";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { resolveNextPath } from "../../../features/auth/components/login-view";
import { createServerSupabaseClient } from "../../../lib/auth/server";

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

  redirect(next ?? "/organisations");
}
