import type { VerifiedClaims } from "@/lib/db/with-user-transaction";

// Shared validation for Supabase claims payloads. Keeps the empty/missing
// subject failure identical wherever claims cross a trust boundary.
export function verifiedClaimsFromSupabaseClaims(
  raw: unknown,
): VerifiedClaims | null {
  if (typeof raw !== "object" || raw === null) {
    return null;
  }
  const sub = (raw as { sub?: unknown }).sub;
  if (typeof sub !== "string" || sub === "") {
    return null;
  }
  return {
    sub,
    claims: Object.fromEntries(Object.entries(raw as Record<string, unknown>)),
  };
}
