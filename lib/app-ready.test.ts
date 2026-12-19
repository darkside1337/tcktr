import { describe, expect, test } from "vitest";
import { appReadyRoute, isAppReady } from "@/lib/app-ready";

describe("app readiness contract", () => {
  test("an absent or stale marker is not ready", () => {
    expect(isAppReady(null, "/o/acme/tickets")).toBe(false);
    // A client navigation must not look ready while the previous route's
    // marker is still the only one in the document.
    expect(isAppReady("/o/acme/settings", "/o/acme/tickets")).toBe(false);
  });

  test("a query-only navigation is not ready until its own commit", () => {
    expect(
      isAppReady("/o/acme/tickets?page=1", "/o/acme/tickets", "?page=2"),
    ).toBe(false);
    expect(isAppReady("/o/acme/tickets", "/o/acme/tickets", "?page=2")).toBe(
      false,
    );
    expect(
      isAppReady("/o/acme/tickets?page=2", "/o/acme/tickets", "?page=2"),
    ).toBe(true);
  });

  test("the marker names the route React hydrated", () => {
    expect(isAppReady("/o/acme/tickets", "/o/acme/tickets")).toBe(true);
    expect(
      isAppReady("/o/acme/tickets?page=2", "/o/acme/tickets", "?page=2"),
    ).toBe(true);
  });

  test("equivalent query encodings compare equal", () => {
    const marker = appReadyRoute("/o/acme/tickets", "?q=a%20b");
    expect(marker).toBe("/o/acme/tickets?q=a+b");
    expect(isAppReady(marker, "/o/acme/tickets", "?q=a+b")).toBe(true);
    expect(isAppReady(marker, "/o/acme/tickets", "?q=a%20b")).toBe(true);
  });
});
