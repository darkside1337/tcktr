import { describe, expect, it } from "vitest";
import {
  AUDIT_DATE_RANGES,
  AUDIT_DATE_RANGE_LABELS,
  AUDIT_EVENT_TYPE_LABELS,
  AUDIT_LOG_EVENT_TYPES,
  AUDIT_LOG_PAGE_SIZE,
  buildAuditLogHref,
  hasAuditLogFilters,
  parseAuditLogSearchParams,
  type AuditLogFilters,
} from "../schemas";

const DEFAULTS: AuditLogFilters = {
  type: undefined,
  actor: undefined,
  range: "all",
  page: 1,
};

const ACTOR = "11111111-1111-4111-8111-111111111111";

describe("audit log vocabulary", () => {
  it("fixes the page size at eight rows", () => {
    expect(AUDIT_LOG_PAGE_SIZE).toBe(8);
  });

  it("lists every organisation event type, including account deletion", () => {
    expect(AUDIT_LOG_EVENT_TYPES).toEqual([
      "invitation.created",
      "invitation.regenerated",
      "invitation.accepted",
      "invitation.revoked",
      "membership.removed",
      "membership.suspended",
      "membership.reactivated",
      "membership.role_changed",
      "membership.account_deleted",
    ]);
    expect(AUDIT_EVENT_TYPE_LABELS["membership.account_deleted"]).toBe(
      "Deleted their account",
    );
    expect(Object.keys(AUDIT_EVENT_TYPE_LABELS)).toEqual([
      ...AUDIT_LOG_EVENT_TYPES,
    ]);
  });

  it("lists the four date ranges with their labels", () => {
    expect(AUDIT_DATE_RANGES).toEqual(["24h", "7d", "30d", "all"]);
    expect(AUDIT_DATE_RANGE_LABELS).toEqual({
      "24h": "Last 24 hours",
      "7d": "7 days",
      "30d": "30 days",
      all: "All time",
    });
  });
});

describe("parseAuditLogSearchParams", () => {
  it("falls back to the defaults when nothing is provided", () => {
    expect(parseAuditLogSearchParams(undefined)).toEqual(DEFAULTS);
    expect(parseAuditLogSearchParams({})).toEqual(DEFAULTS);
  });

  it("keeps valid filter and page values", () => {
    expect(
      parseAuditLogSearchParams({
        type: "membership.role_changed",
        actor: ACTOR,
        range: "7d",
        page: "3",
      }),
    ).toEqual({
      type: "membership.role_changed",
      actor: ACTOR,
      range: "7d",
      page: 3,
    });
  });

  it.each(AUDIT_LOG_EVENT_TYPES)("accepts the %s event type", (type) => {
    expect(parseAuditLogSearchParams({ type }).type).toBe(type);
  });

  it.each(AUDIT_DATE_RANGES)("accepts the %s date range", (range) => {
    expect(parseAuditLogSearchParams({ range }).range).toBe(range);
  });

  it("treats a repeated single-valued filter as invalid", () => {
    const parsed = parseAuditLogSearchParams({
      type: ["invitation.created", "invitation.revoked"],
      actor: [ACTOR, ACTOR],
      range: ["24h", "7d"],
    });
    expect(parsed.type).toBeUndefined();
    expect(parsed.actor).toBeUndefined();
    expect(parsed.range).toBe("all");
  });

  it("falls back per field on unknown values instead of throwing", () => {
    expect(
      parseAuditLogSearchParams({
        type: "membership.deleted",
        actor: "not-a-uuid",
        range: "90d",
        page: "not-a-number",
      }),
    ).toEqual(DEFAULTS);
  });

  it("keeps the fields that are valid when a sibling is invalid", () => {
    expect(
      parseAuditLogSearchParams({
        type: "invitation.created",
        actor: "not-a-uuid",
        range: "30d",
        page: "0",
      }),
    ).toEqual({
      type: "invitation.created",
      actor: undefined,
      range: "30d",
      page: 1,
    });
  });

  it("accepts the page bounds and rejects a page outside them", () => {
    expect(parseAuditLogSearchParams({ page: "1" }).page).toBe(1);
    expect(parseAuditLogSearchParams({ page: "100000" }).page).toBe(100000);
    expect(parseAuditLogSearchParams({ page: "0" }).page).toBe(1);
    expect(parseAuditLogSearchParams({ page: "-3" }).page).toBe(1);
    expect(parseAuditLogSearchParams({ page: "100001" }).page).toBe(1);
    expect(parseAuditLogSearchParams({ page: "2.5" }).page).toBe(1);
  });
});

describe("hasAuditLogFilters", () => {
  it("is false for the defaults and for a page number alone", () => {
    expect(hasAuditLogFilters(DEFAULTS)).toBe(false);
    expect(hasAuditLogFilters({ ...DEFAULTS, page: 4 })).toBe(false);
    expect(hasAuditLogFilters({ ...DEFAULTS, range: "all" })).toBe(false);
  });

  it("is true for each real filter", () => {
    expect(
      hasAuditLogFilters({ ...DEFAULTS, type: "invitation.created" }),
    ).toBe(true);
    expect(hasAuditLogFilters({ ...DEFAULTS, actor: ACTOR })).toBe(true);
    expect(hasAuditLogFilters({ ...DEFAULTS, range: "24h" })).toBe(true);
  });
});

describe("buildAuditLogHref", () => {
  it("builds the bare route for the defaults", () => {
    expect(buildAuditLogHref("acme", DEFAULTS)).toBe("/o/acme/audit");
  });

  it("omits page 1 and range=all but keeps an explicit page", () => {
    expect(
      buildAuditLogHref("acme", { ...DEFAULTS, range: "all", page: 1 }),
    ).toBe("/o/acme/audit");
    expect(buildAuditLogHref("acme", { ...DEFAULTS, page: 2 })).toBe(
      "/o/acme/audit?page=2",
    );
  });

  it("keeps the canonical key order type, actor, range, page", () => {
    expect(
      buildAuditLogHref("acme", {
        type: "membership.removed",
        actor: ACTOR,
        range: "30d",
        page: 5,
      }),
    ).toBe(
      `/o/acme/audit?type=membership.removed&actor=${ACTOR}&range=30d&page=5`,
    );
  });

  it("keeps the slug exactly as the route received it", () => {
    expect(
      buildAuditLogHref("acme-e2e", {
        ...DEFAULTS,
        type: "invitation.created",
      }),
    ).toBe("/o/acme-e2e/audit?type=invitation.created");
  });
});
