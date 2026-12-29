import { describe, expect, it } from "vitest";
import {
  SESSION_EXPIRED_LOGIN_HREF,
  sessionExpiredLoginHref,
} from "@/lib/auth/session-expired-login";

describe("sessionExpiredLoginHref", () => {
  it("builds the no-next server redirect", () => {
    expect(sessionExpiredLoginHref()).toBe("/login?reason=session-expired");
    expect(SESSION_EXPIRED_LOGIN_HREF).toBe("/login?reason=session-expired");
  });

  it("encodes next with encodeURIComponent by default", () => {
    expect(sessionExpiredLoginHref("/o/acme/tickets/7?from=%2Fo")).toBe(
      "/login?reason=session-expired&next=%2Fo%2Facme%2Ftickets%2F7%3Ffrom%3D%252Fo",
    );
    expect(sessionExpiredLoginHref("/account")).toBe(
      "/login?reason=session-expired&next=%2Faccount",
    );
    expect(sessionExpiredLoginHref("/o/a b/7?q=it's~x")).toBe(
      "/login?reason=session-expired&next=%2Fo%2Fa%20b%2F7%3Fq%3Dit's~x",
    );
  });

  it("preserves URLSearchParams encoding for callers that used it", () => {
    expect(sessionExpiredLoginHref("/o/acme/settings", "search-params")).toBe(
      "/login?reason=session-expired&next=%2Fo%2Facme%2Fsettings",
    );
    expect(
      sessionExpiredLoginHref("/organisations?create=1", "search-params"),
    ).toBe("/login?reason=session-expired&next=%2Forganisations%3Fcreate%3D1");
    expect(sessionExpiredLoginHref("/o/a b/7?q=it's~x", "search-params")).toBe(
      "/login?reason=session-expired&next=%2Fo%2Fa+b%2F7%3Fq%3Dit%27s%7Ex",
    );
  });
});
