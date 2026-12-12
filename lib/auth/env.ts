// Public Supabase values only. This module is safe for both the browser and
// the server; secrets live in server-only modules.
// The value is passed in rather than read here: Next.js only inlines
// NEXT_PUBLIC_* references written statically in the browser bundle, so each
// caller must keep `process.env.NEXT_PUBLIC_…` at its own call site.
function requiredPublicEnv(name: string, value: string | undefined): string {
  if (!value) {
    throw new Error(`${name} is not set`);
  }
  return value;
}

export function getSupabaseUrl(): string {
  return requiredPublicEnv(
    "NEXT_PUBLIC_SUPABASE_URL",
    process.env.NEXT_PUBLIC_SUPABASE_URL,
  );
}

export function getSupabasePublishableKey(): string {
  return requiredPublicEnv(
    "NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY",
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY,
  );
}
