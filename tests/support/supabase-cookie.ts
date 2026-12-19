// Matches @supabase/supabase-js@2.120.0 defaultStorageKey:
// `sb-${new URL(url).hostname.split(".")[0]}-auth-token`
// and auth-js/ssr fixed PKCE verifier key: `${storageKey}-code-verifier`.
export function supabaseCodeVerifierCookieName(supabaseUrl: string): string {
  const hostname = new URL(supabaseUrl).hostname;
  const projectRef = hostname.split(".")[0];
  return `sb-${projectRef}-auth-token-code-verifier`;
}
