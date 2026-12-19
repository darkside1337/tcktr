import { describe, expect, it } from "vitest";
import { supabaseCodeVerifierCookieName } from "@/tests/support/supabase-cookie";

// Source: supabase-js@2.120.0 defaultStorageKey = `sb-${hostname.split(".")[0]}-auth-token`
// and auth-js/ssr fixed PKCE key = `${storageKey}-code-verifier`.
describe("supabaseCodeVerifierCookieName", () => {
  it("derives the code-verifier cookie name for a 127.0.0.1 URL", () => {
    expect(supabaseCodeVerifierCookieName("http://127.0.0.1:54321")).toBe(
      "sb-127-auth-token-code-verifier",
    );
  });

  it("derives the code-verifier cookie name for a localhost URL", () => {
    expect(supabaseCodeVerifierCookieName("http://localhost:54321")).toBe(
      "sb-localhost-auth-token-code-verifier",
    );
  });

  it("derives the code-verifier cookie name for an IPv6 loopback URL", () => {
    expect(supabaseCodeVerifierCookieName("http://[::1]:54321")).toBe(
      "sb-[::1]-auth-token-code-verifier",
    );
  });
});
