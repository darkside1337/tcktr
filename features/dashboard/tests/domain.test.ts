import { describe, expect, it } from "vitest";
import {
  TICKET_PRIORITIES,
  TICKET_STATUSES,
  type TicketPriority,
  type TicketStatus,
} from "../../tickets/schemas";
import {
  DASHBOARD_PREVIEW_LIMIT,
  dashboardRevision,
  formatCountsUpdatedAt,
  isCountsRevisionStale,
  type DashboardCounts,
  type DashboardRevisionInput,
} from "../domain";

function counts(overrides: Partial<DashboardCounts> = {}): DashboardCounts {
  return {
    total: 38,
    byStatus: {
      open: 9,
      in_progress: 14,
      waiting_for_customer: 7,
      resolved: 5,
      closed: 3,
    },
    byPriority: { low: 6, normal: 21, high: 9, urgent: 2 },
    assignedToViewer: 6,
    unassigned: 4,
    ...overrides,
  };
}

function revisionInput(
  overrides: Partial<DashboardRevisionInput> = {},
): DashboardRevisionInput {
  return {
    ...counts(),
    changeToken: "38:2026-12-18 09:41:00+00",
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

  it("canonicalises status and priority key order", () => {
    const base = revisionInput();
    const reordered: DashboardRevisionInput = {
      ...base,
      byStatus: Object.fromEntries(
        [...TICKET_STATUSES]
          .reverse()
          .map((status) => [status, base.byStatus[status]]),
      ) as Record<TicketStatus, number>,
      byPriority: Object.fromEntries(
        [...TICKET_PRIORITIES]
          .reverse()
          .map((priority) => [priority, base.byPriority[priority]]),
      ) as Record<TicketPriority, number>,
    };

    expect(dashboardRevision(reordered)).toBe(dashboardRevision(base));
  });

  it("changes for every count field and the change token", () => {
    const base = revisionInput();
    const baseRevision = dashboardRevision(base);
    const mutations: Array<[string, DashboardRevisionInput]> = [
      ["total", { ...base, total: base.total + 1 }],
      ...TICKET_STATUSES.map((status): [string, DashboardRevisionInput] => [
        `status:${status}`,
        {
          ...base,
          byStatus: { ...base.byStatus, [status]: base.byStatus[status] + 1 },
        },
      ]),
      ...TICKET_PRIORITIES.map((priority): [string, DashboardRevisionInput] => [
        `priority:${priority}`,
        {
          ...base,
          byPriority: {
            ...base.byPriority,
            [priority]: base.byPriority[priority] + 1,
          },
        },
      ]),
      [
        "assignedToViewer",
        { ...base, assignedToViewer: base.assignedToViewer + 1 },
      ],
      ["unassigned", { ...base, unassigned: base.unassigned + 1 }],
      ["changeToken", { ...base, changeToken: `${base.changeToken}:changed` }],
    ];

    for (const [field, mutated] of mutations) {
      expect(dashboardRevision(mutated), field).not.toBe(baseRevision);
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
