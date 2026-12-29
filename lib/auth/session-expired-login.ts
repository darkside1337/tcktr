export const SESSION_EXPIRED_LOGIN_HREF = "/login?reason=session-expired";

export type NextEncoding = "component" | "search-params";

// Preserves the two encodings callers already emitted: encodeURIComponent and
// URLSearchParams differ on spaces, apostrophes, and tildes.
export function sessionExpiredLoginHref(
  next?: string,
  encoding: NextEncoding = "component",
): string {
  if (next === undefined) {
    return SESSION_EXPIRED_LOGIN_HREF;
  }
  if (encoding === "search-params") {
    return `/login?${new URLSearchParams({
      reason: "session-expired",
      next,
    }).toString()}`;
  }
  return `${SESSION_EXPIRED_LOGIN_HREF}&next=${encodeURIComponent(next)}`;
}
