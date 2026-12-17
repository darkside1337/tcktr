import { createBrowserClient } from "@supabase/ssr";
import type { SupabaseClient } from "@supabase/supabase-js";
import { getSupabasePublishableKey, getSupabaseUrl } from "./env";

// Public environment values only: this module must stay safe for client
// bundles. The auth manager persists the session in cookies.
export function createBrowserSupabaseClient(): SupabaseClient {
  return createBrowserClient(getSupabaseUrl(), getSupabasePublishableKey(), {
    cookieOptions: { secure: process.env.NODE_ENV === "production" },
  });
}
