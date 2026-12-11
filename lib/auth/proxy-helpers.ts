// Headers @supabase/ssr documents for responses that carry auth cookies. A
// proxy response may be replaced while cookies are written, so these must be
// copied onto the replacement and never dropped.
export const PRIVATE_NO_STORE_HEADERS = {
  "Cache-Control": "private, no-cache, no-store, must-revalidate, max-age=0",
  Expires: "0",
  Pragma: "no-cache",
} as const;

export function copyCacheHeaders(
  target: Headers,
  source: Record<string, string>,
): void {
  for (const [name, value] of Object.entries(source)) {
    target.set(name, value);
  }
}

export function applyNoStoreHeaders(target: Headers): void {
  copyCacheHeaders(target, PRIVATE_NO_STORE_HEADERS);
}

// Mirrors the proxy matcher: static assets and files never need a session
// refresh, so the library is not invoked for them.
export function shouldRefreshSession(pathname: string): boolean {
  if (pathname.startsWith("/_next/")) {
    return false;
  }
  if (pathname === "/favicon.ico") {
    return false;
  }
  return !/\.[^/]+$/.test(pathname);
}
