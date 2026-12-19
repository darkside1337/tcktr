import { describe, expect, it } from "vitest";
import { formatRelativeTime } from "@/lib/time/relative-time";

const NOW = new Date("2026-12-13T12:00:00.000Z");

function ago(milliseconds: number): string {
  return new Date(NOW.getTime() - milliseconds).toISOString();
}

describe("formatRelativeTime", () => {
  it("reads just now below a minute", () => {
    expect(formatRelativeTime(ago(0), NOW)).toBe("just now");
    expect(formatRelativeTime(ago(59_000), NOW)).toBe("just now");
  });

  it("rounds up to one minute at exactly sixty seconds", () => {
    expect(formatRelativeTime(ago(60_000), NOW)).toBe("1 minute ago");
    expect(formatRelativeTime(ago(119_000), NOW)).toBe("1 minute ago");
  });

  it("counts minutes up to fifty-nine", () => {
    expect(formatRelativeTime(ago(2 * 60_000), NOW)).toBe("2 minutes ago");
    expect(formatRelativeTime(ago(59 * 60_000), NOW)).toBe("59 minutes ago");
  });

  it("switches to hours at sixty minutes", () => {
    expect(formatRelativeTime(ago(60 * 60_000), NOW)).toBe("1 hour ago");
    expect(formatRelativeTime(ago(2 * 60 * 60_000), NOW)).toBe("2 hours ago");
    expect(formatRelativeTime(ago(23 * 60 * 60_000), NOW)).toBe("23 hours ago");
  });

  it("switches to days at twenty-four hours", () => {
    expect(formatRelativeTime(ago(24 * 60 * 60_000), NOW)).toBe("1 day ago");
    expect(formatRelativeTime(ago(2 * 24 * 60 * 60_000), NOW)).toBe(
      "2 days ago",
    );
    expect(formatRelativeTime(ago(29 * 24 * 60 * 60_000), NOW)).toBe(
      "29 days ago",
    );
  });

  it("falls back to a day-level date at thirty days", () => {
    expect(formatRelativeTime(ago(30 * 24 * 60 * 60_000), NOW)).toBe(
      "13 Nov 2026",
    );
    expect(formatRelativeTime(ago(38 * 24 * 60 * 60_000), NOW)).toBe(
      "5 Nov 2026",
    );
    expect(formatRelativeTime("2025-01-02T08:30:00.000Z", NOW)).toBe(
      "2 Jan 2025",
    );
  });

  it("never prints a negative count for a future timestamp", () => {
    expect(formatRelativeTime(ago(-5_000), NOW)).toBe("just now");
  });
});
