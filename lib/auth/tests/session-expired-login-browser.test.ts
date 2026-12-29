import { afterEach, describe, expect, it, vi } from "vitest";
import { currentSessionExpiredLoginHref } from "@/lib/auth/session-expired-login-browser";

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("currentSessionExpiredLoginHref", () => {
  it("builds the login URL from the current path and search", () => {
    vi.stubGlobal("window", {
      location: {
        pathname: "/o/acme/tickets/7",
        search: "?from=%2Fo%2Facme%2Ftickets",
        hash: "#reply",
      },
    });

    expect(currentSessionExpiredLoginHref()).toBe(
      "/login?reason=session-expired&next=%2Fo%2Facme%2Ftickets%2F7%3Ffrom%3D%252Fo%252Facme%252Ftickets",
    );
  });

  it("omits an empty search", () => {
    vi.stubGlobal("window", {
      location: { pathname: "/o/acme/tickets/new", search: "" },
    });

    expect(currentSessionExpiredLoginHref()).toBe(
      "/login?reason=session-expired&next=%2Fo%2Facme%2Ftickets%2Fnew",
    );
  });
});
