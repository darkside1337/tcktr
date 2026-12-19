// The app-owned readiness contract shared by the client marker and the e2e
// helpers. The attribute names the URL React has committed, pathname and
// search, so a wait can tell a completed route from a stale marker left by the
// previous one even when only the query string changed.
export const APP_READY_ATTRIBUTE = "data-app-ready";

// Both the marker writer and the waiter normalise through URLSearchParams, so
// equivalent encodings (`%20` versus `+`) compare equal and the marker is not
// sensitive to how the URL was spelled.
export function appReadyRoute(pathname: string, search: string): string {
  const query = new URLSearchParams(search).toString();
  return query ? `${pathname}?${query}` : pathname;
}

export function isAppReady(
  marker: string | null | undefined,
  pathname: string,
  search = "",
): boolean {
  return marker === appReadyRoute(pathname, search);
}
