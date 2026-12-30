import { describe, expect, it } from "vitest";
import { supabaseCodeVerifierCookieName } from "@/tests/support/supabase-cookie";
import { REAL_AUTH_COOKIE } from "@/lib/auth/cookies";

// The real browser/server clients use the explicit named storage key, so the
// PKCE verifier cookie is `${REAL_AUTH_COOKIE}-code-verifier`.
describe("supabaseCodeVerifierCookieName", () => {
  it("uses the named real auth cookie code-verifier key", () => {
    expect(supabaseCodeVerifierCookieName("http://127.0.0.1:54321")).toBe(
      `${REAL_AUTH_COOKIE}-code-verifier`,
    );
  });

  it("does not depend on the legacy default project-ref key", () => {
    expect(supabaseCodeVerifierCookieName("http://localhost:54321")).not.toBe(
      "sb-localhost-auth-token-code-verifier",
    );
  });
});
