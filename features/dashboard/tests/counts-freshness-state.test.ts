import { describe, expect, it } from "vitest";
import {
  canProbeCounts,
  isCountsNoticeStale,
  isCurrentCountsProbe,
} from "@/features/dashboard/components/counts-freshness-state";

const CHECKED = { revision: "rev-2", updatedAt: "2026-12-18T09:41:00.000Z" };

describe("isCountsNoticeStale", () => {
  it("is false before any check has found a newer revision", () => {
    expect(isCountsNoticeStale(null, "rev-1", CHECKED.updatedAt)).toBe(false);
  });

  it("is true when the checked revision differs and the page props still match", () => {
    expect(isCountsNoticeStale(CHECKED, "rev-1", CHECKED.updatedAt)).toBe(true);
  });

  it("is false when the checked revision is the page's own revision", () => {
    expect(isCountsNoticeStale(CHECKED, "rev-2", CHECKED.updatedAt)).toBe(
      false,
    );
  });

  it("retires the notice when a refresh changes updatedAt", () => {
    expect(
      isCountsNoticeStale(CHECKED, "rev-1", "2026-12-18T09:42:00.000Z"),
    ).toBe(false);
  });

  it("stays retired for the new page even if its revision matches the old check", () => {
    expect(
      isCountsNoticeStale(CHECKED, "rev-2", "2026-12-18T09:42:00.000Z"),
    ).toBe(false);
  });
});

describe("canProbeCounts", () => {
  it("probes only when nothing is in flight and no refresh is pending", () => {
    expect(canProbeCounts(false, false)).toBe(true);
  });

  it("skips while a check is in flight", () => {
    expect(canProbeCounts(true, false)).toBe(false);
  });

  it("skips while a refresh is pending", () => {
    expect(canProbeCounts(false, true)).toBe(false);
  });

  it("skips when both are true", () => {
    expect(canProbeCounts(true, true)).toBe(false);
  });
});

describe("isCurrentCountsProbe", () => {
  it("accepts the response of the newest probe", () => {
    expect(isCurrentCountsProbe(3, 3)).toBe(true);
  });

  it("discards a response superseded by a later probe", () => {
    expect(isCurrentCountsProbe(2, 3)).toBe(false);
  });

  it("discards a response from a generation that never started", () => {
    expect(isCurrentCountsProbe(4, 3)).toBe(false);
  });
});
