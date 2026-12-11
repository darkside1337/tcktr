import { describe, expect, it } from "vitest";
import {
  buildQueueHref,
  hasActiveFilters,
  parseQueueSearchParams,
} from "../schemas";

describe("queue search params", () => {
  it("falls back to the defaults when nothing is provided", () => {
    expect(parseQueueSearchParams(undefined)).toEqual({
      q: "",
      status: undefined,
      priority: undefined,
      assignee: undefined,
      page: 1,
    });
    expect(parseQueueSearchParams({})).toEqual({
      q: "",
      status: undefined,
      priority: undefined,
      assignee: undefined,
      page: 1,
    });
  });

  it("keeps valid filter and page values", () => {
    expect(
      parseQueueSearchParams({
        q: "  invoice  ",
        status: "in_progress",
        priority: "urgent",
        assignee: "unassigned",
        page: "3",
      }),
    ).toEqual({
      q: "invoice",
      status: "in_progress",
      priority: "urgent",
      assignee: "unassigned",
      page: 3,
    });
  });

  it("keeps a valid assignee uuid", () => {
    const assignee = "11111111-1111-4111-8111-111111111111";
    expect(parseQueueSearchParams({ assignee }).assignee).toBe(assignee);
  });

  it("falls back per field on invalid input instead of throwing", () => {
    expect(
      parseQueueSearchParams({
        q: ["a", "b"],
        status: "deleted",
        priority: "critical",
        assignee: "everyone",
        page: "not-a-number",
      }),
    ).toEqual({
      q: "",
      status: undefined,
      priority: undefined,
      assignee: undefined,
      page: 1,
    });
  });

  it("accepts the page cap and rejects a page below one or above it", () => {
    expect(parseQueueSearchParams({ page: "100000" }).page).toBe(100000);
    expect(parseQueueSearchParams({ page: "0" }).page).toBe(1);
    expect(parseQueueSearchParams({ page: "-4" }).page).toBe(1);
    expect(parseQueueSearchParams({ page: "100001" }).page).toBe(1);
    expect(parseQueueSearchParams({ page: "2.5" }).page).toBe(1);
  });

  it("knows whether a filter is active, ignoring the page number", () => {
    expect(hasActiveFilters(parseQueueSearchParams({ page: "2" }))).toBe(false);
    expect(hasActiveFilters(parseQueueSearchParams({ q: "x" }))).toBe(true);
    expect(hasActiveFilters(parseQueueSearchParams({ status: "open" }))).toBe(
      true,
    );
    expect(hasActiveFilters(parseQueueSearchParams({ priority: "low" }))).toBe(
      true,
    );
    expect(
      hasActiveFilters(parseQueueSearchParams({ assignee: "unassigned" })),
    ).toBe(true);
  });

  it("builds a canonical href and omits the default page", () => {
    const base = parseQueueSearchParams({});
    expect(buildQueueHref("acme", base)).toBe("/o/acme/tickets");
    expect(buildQueueHref("acme", { ...base, page: 1 })).toBe(
      "/o/acme/tickets",
    );
    expect(
      buildQueueHref("acme", {
        ...base,
        q: "two words",
        status: "open",
        page: 2,
      }),
    ).toBe("/o/acme/tickets?q=two+words&status=open&page=2");
  });
});
