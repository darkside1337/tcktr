import { describe, expect, it } from "vitest";
import {
  DASHBOARD_PREVIEW_LIMIT,
  dashboardRevision,
  formatCountsUpdatedAt,
  isCountsRevisionStale,
  type DashboardRevisionInput,
} from "@/features/dashboard/domain";

function revisionInput(
  overrides: Partial<DashboardRevisionInput> = {},
): DashboardRevisionInput {
  return {
    revision: "38",
    ...overrides,
  };
}

describe("DASHBOARD_PREVIEW_LIMIT", () => {
  it("previews six rows per queue panel", () => {
    expect(DASHBOARD_PREVIEW_LIMIT).toBe(6);
  });
});

describe("dashboardRevision", () => {
  it("returns the same non-empty revision for the same input", () => {
    const revision = dashboardRevision(revisionInput());

    expect(revision).toBeTruthy();
    expect(dashboardRevision(revisionInput())).toBe(revision);
  });

  it("is derived only from the organisation revision counter", () => {
    // No counts or viewer dimension: two viewers with different counts but the
    // same counter value must produce the same freshness token.
    expect(dashboardRevision({ revision: "7" })).toBe(
      dashboardRevision({ revision: "7" }),
    );
  });

  it("changes whenever the counter changes", () => {
    const base = revisionInput();
    const baseRevision = dashboardRevision(base);

    for (const revision of ["0", "39", "38:changed", ""]) {
      expect(
        dashboardRevision({ ...base, revision }),
        `revision:${revision}`,
      ).not.toBe(baseRevision);
    }
  });
});

describe("isCountsRevisionStale", () => {
  it("is false for a missing or equal checked revision", () => {
    expect(isCountsRevisionStale("rev-1", null)).toBe(false);
    expect(isCountsRevisionStale("rev-1", undefined)).toBe(false);
    expect(isCountsRevisionStale("rev-1", "rev-1")).toBe(false);
  });

  it("is true only for a different non-null revision", () => {
    expect(isCountsRevisionStale("rev-1", "rev-2")).toBe(true);
    expect(isCountsRevisionStale("", "rev-2")).toBe(true);
  });
});

describe("formatCountsUpdatedAt", () => {
  it("formats UTC hours and minutes zero-padded", () => {
    expect(formatCountsUpdatedAt("2026-12-18T09:41:00.000Z")).toBe("09:41");
  });

  it("handles midnight and afternoon", () => {
    expect(formatCountsUpdatedAt("2026-12-18T00:05:00.000Z")).toBe("00:05");
    expect(formatCountsUpdatedAt("2026-12-18T13:07:00.000Z")).toBe("13:07");
    expect(formatCountsUpdatedAt("2026-12-18T23:59:59.999Z")).toBe("23:59");
  });

  it("converts an offset timestamp to UTC", () => {
    expect(formatCountsUpdatedAt("2026-12-18T11:41:00+02:00")).toBe("09:41");
  });
});
