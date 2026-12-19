import { describe, expect, it } from "vitest";
import {
  applyNoStoreHeaders,
  copyCacheHeaders,
  PRIVATE_NO_STORE_HEADERS,
  shouldRefreshSession,
} from "@/lib/auth/proxy-helpers";

describe("proxy cache headers", () => {
  it("emits the documented private/no-store headers", () => {
    const headers = new Headers();
    applyNoStoreHeaders(headers);

    expect(headers.get("Cache-Control")).toBe(
      "private, no-cache, no-store, must-revalidate, max-age=0",
    );
    expect(headers.get("Expires")).toBe("0");
    expect(headers.get("Pragma")).toBe("no-cache");
  });

  it("copies every header supplied by the Supabase cookie adapter", () => {
    const headers = new Headers({ "X-Keep": "yes" });
    copyCacheHeaders(headers, {
      "Cache-Control": "private, no-store",
      Expires: "0",
    });

    expect(headers.get("X-Keep")).toBe("yes");
    expect(headers.get("Cache-Control")).toBe("private, no-store");
    expect(headers.get("Expires")).toBe("0");
    expect(PRIVATE_NO_STORE_HEADERS.Pragma).toBe("no-cache");
  });
});

describe("shouldRefreshSession", () => {
  it.each(["/", "/login", "/o/acme/tickets", "/auth/callback"])(
    "refreshes the session for %s",
    (pathname) => {
      expect(shouldRefreshSession(pathname)).toBe(true);
    },
  );

  it.each([
    "/_next/static/chunks/app.js",
    "/_next/image?url=%2Flogo.png",
    "/favicon.ico",
    "/logo.png",
    "/assets/font.woff2",
  ])("skips static path %s", (pathname) => {
    expect(shouldRefreshSession(pathname)).toBe(false);
  });
});
