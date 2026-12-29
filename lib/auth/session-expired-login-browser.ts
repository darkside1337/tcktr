import { sessionExpiredLoginHref } from "./session-expired-login";

export function currentSessionExpiredLoginHref(): string {
  const next = `${window.location.pathname}${window.location.search}`;
  return sessionExpiredLoginHref(next, "search-params");
}
