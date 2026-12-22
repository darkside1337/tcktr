import { describe, expect, it } from "vitest";
import {
  AUDIT_DATE_RANGES,
  AUDIT_DATE_RANGE_KEYS,
  AUDIT_EVENT_TYPE_KEYS,
  AUDIT_LOG_EVENT_TYPES,
  AUDIT_LOG_PAGE_SIZE,
  buildAuditLogHref,
  encodeAuditLogAsOf,
  hasAuditLogFilters,
  parseAuditLogAsOf,
  parseAuditLogSearchParams,
  type AuditLogFilters,
} from "@/features/audit/schemas";
import { createTestTranslator } from "@/tests/support/i18n";

const t = createTestTranslator("en-GB");

const DEFAULTS: AuditLogFilters = {
  type: undefined,
  actor: undefined,
  range: "all",
  page: 1,
};

const ACTOR = "11111111-1111-4111-8111-111111111111";
const AS_OF =
  "2026-12-19T10:11:12.123456Z_11111111-1111-4111-8111-111111111111";

describe("audit log snapshot boundary", () => {
  it("round-trips the exact microsecond timestamp and id", () => {
    expect(
      parseAuditLogAsOf(
        encodeAuditLogAsOf({
          createdAt: "2026-12-19T10:11:12.123456Z",
          id: ACTOR,
        }),
      ),
    ).toEqual({ createdAt: "2026-12-19T10:11:12.123456Z", id: ACTOR });
    expect(parseAuditLogAsOf(AS_OF)).toEqual({
      createdAt: "2026-12-19T10:11:12.123456Z",
      id: ACTOR,
    });
  });

  it("canonicalises the id to lower case without touching the timestamp", () => {
    expect(
      encodeAuditLogAsOf({
        createdAt: "2026-12-19T10:11:12.123456Z",
        id: ACTOR.toUpperCase(),
      }),
    ).toBe(AS_OF);
  });

  it.each([
    ["missing", undefined],
    ["empty", ""],
    ["no id", "2026-12-19T10:11:12.123456Z"],
    ["no timestamp", `_${ACTOR}`],
    ["millisecond timestamp", `2026-12-19T10:11:12.123_${ACTOR}`],
    ["offset timestamp", `2026-12-19T11:11:12.123456+01:00_${ACTOR}`],
    ["impossible date", `2026-02-30T10:11:12.123456Z_${ACTOR}`],
    ["bad uuid", "2026-12-19T10:11:12.123456Z_not-a-uuid"],
    ["trailing text", `${AS_OF}_extra`],
  ])("ignores a %s value", (_name, value) => {
    expect(parseAuditLogAsOf(value)).toBeNull();
  });
});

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
    expect(t(AUDIT_EVENT_TYPE_KEYS["membership.account_deleted"])).toBe(
      "Deleted their account",
    );
    expect(Object.keys(AUDIT_EVENT_TYPE_KEYS)).toEqual([
      ...AUDIT_LOG_EVENT_TYPES,
    ]);
  });

  it("lists the four date ranges with their labels", () => {
    expect(AUDIT_DATE_RANGES).toEqual(["24h", "7d", "30d", "all"]);
    expect(
      Object.fromEntries(
        AUDIT_DATE_RANGES.map((range) => [
          range,
          t(AUDIT_DATE_RANGE_KEYS[range]),
        ]),
      ),
    ).toEqual({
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

  it("keeps a valid snapshot boundary and ignores a malformed one", () => {
    expect(parseAuditLogSearchParams({ asOf: AS_OF }).asOf).toBe(AS_OF);
    expect(
      parseAuditLogSearchParams({ asOf: "2026-12-19T10:11:12Z_not-a-uuid" })
        .asOf,
    ).toBeUndefined();
    expect(parseAuditLogSearchParams({ asOf: [AS_OF, AS_OF] }).asOf).toBe(
      undefined,
    );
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

  it("does not treat the snapshot boundary as a filter", () => {
    expect(hasAuditLogFilters({ ...DEFAULTS, asOf: AS_OF })).toBe(false);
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

  it("carries the snapshot boundary last, after the page", () => {
    const filters: AuditLogFilters = {
      type: "membership.removed",
      actor: ACTOR,
      range: "30d",
      page: 5,
      asOf: AS_OF,
    };
    expect(buildAuditLogHref("acme", filters)).toBe(
      `/o/acme/audit?${new URLSearchParams({
        type: "membership.removed",
        actor: ACTOR,
        range: "30d",
        page: "5",
        asOf: AS_OF,
      }).toString()}`,
    );
  });
});
