// Matches the named real Supabase cookie storageKey used by lib/auth/cookies.ts
// and auth-js/ssr fixed PKCE verifier key: `${storageKey}-code-verifier`.
import { REAL_AUTH_COOKIE } from "@/lib/auth/cookies";

export function supabaseCodeVerifierCookieName(_supabaseUrl: string): string {
  return `${REAL_AUTH_COOKIE}-code-verifier`;
}
