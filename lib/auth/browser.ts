import { createBrowserClient } from "@supabase/ssr";
import type { SupabaseClient } from "@supabase/supabase-js";
import { getSupabasePublishableKey, getSupabaseUrl } from "./env";
import {
  authCookieNameForMode,
  secureAuthCookies,
  type AuthMode,
} from "./cookies";

type CachedBrowserClient = {
  url: string;
  key: string;
  client: SupabaseClient;
};

const clients: Partial<Record<AuthMode, CachedBrowserClient>> = {};

// Public environment values only: this module must stay safe for client
// bundles. Each mode owns a stable, independent client and cookie name.
// isSingleton:false bypasses @supabase/ssr's module-level browser singleton so
// the real and demo clients cannot share one storage key.
function getBrowserClientForMode(mode: AuthMode): SupabaseClient {
  const url = getSupabaseUrl();
  const key = getSupabasePublishableKey();
  const cached = clients[mode];
  if (cached && cached.url === url && cached.key === key) {
    return cached.client;
  }
  const client = createBrowserClient(url, key, {
    cookieOptions: {
      name: authCookieNameForMode(mode),
      secure: secureAuthCookies(),
    },
    isSingleton: false,
  });
  clients[mode] = { url, key, client };
  return client;
}

export function getRealBrowserSupabaseClient(): SupabaseClient {
  return getBrowserClientForMode("real");
}

export function getDemoBrowserSupabaseClient(): SupabaseClient {
  return getBrowserClientForMode("demo");
}

// Backwards-compatible real-mode entry point for existing callers. Demo UI
// must call getDemoBrowserSupabaseClient explicitly.
export function createBrowserSupabaseClient(): SupabaseClient {
  return getRealBrowserSupabaseClient();
}
