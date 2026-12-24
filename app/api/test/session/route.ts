import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { z } from "zod";
import { createServerSupabaseClient } from "@/lib/auth/server";
import { assertLocalValue } from "@/lib/db/local-url";
import { logError } from "@/lib/observability/logger";

export const dynamic = "force-dynamic";

const E2E_EMAIL = /^e2e\+[a-z0-9._-]+@example\.test$/;

// Supabase's email provider requires at least six characters and hashes at
// most 72. The address is the only account shape this route may sign in.
const bodySchema = z.object({
  email: z.string().regex(E2E_EMAIL),
  password: z.string().min(6).max(72),
});

function json(status: number, body: unknown) {
  return NextResponse.json(body, {
    status,
    headers: { "Cache-Control": "no-store" },
  });
}

function isLoopbackSupabaseUrl() {
  const value = process.env.NEXT_PUBLIC_SUPABASE_URL;
  if (!value) {
    return false;
  }
  try {
    assertLocalValue("NEXT_PUBLIC_SUPABASE_URL", value);
    return true;
  } catch {
    return false;
  }
}

// The e2e suite runs against a production build (`next build && next start`),
// so NODE_ENV is "production" there and cannot be the switch. An explicit
// flag plus a loopback Supabase URL is the test-only condition: a deployment
// without the flag is 404, and even with it a hosted Supabase URL is refused,
// so this route can never mint a session against a real project.
function isTestAuthEnabled() {
  return process.env.E2E_TEST_AUTH === "1" && isLoopbackSupabaseUrl();
}

export async function POST(request: Request) {
  if (!isTestAuthEnabled()) {
    return json(404, { error: "Not found" });
  }

  try {
    let body: unknown;
    try {
      body = await request.json();
    } catch {
      return json(400, { error: "Invalid request" });
    }

    const parsed = bodySchema.safeParse(body);
    if (!parsed.success) {
      return json(400, { error: "Invalid request" });
    }

    const cookieStore = await cookies();
    const supabase = createServerSupabaseClient(cookieStore);
    const { error } = await supabase.auth.signInWithPassword({
      email: parsed.data.email,
      password: parsed.data.password,
    });

    if (error) {
      return json(401, { error: "Could not create the test session." });
    }

    return json(200, { ok: true });
  } catch (error) {
    await logError("api.test.session.failed", error, {
      route: "/api/test/session",
    });
    return json(500, { error: "Internal server error" });
  }
}
