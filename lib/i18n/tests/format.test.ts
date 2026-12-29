import { describe, expect, it } from "vitest";

import { formats } from "@/i18n/formats";
import {
  formatAttachmentSize,
  formatCount,
  formatCountsUpdatedAtUtc,
  formatList,
  formatNumber,
  formatRelativeTime,
  formatRelativeTimeLabel,
  formatSavedAtLocalParts,
  formatUtcDayMonth,
  formatUtcLongDate,
  formatUtcShortDate,
} from "@/lib/i18n/format";
import { formatCountsUpdatedAt as existingCountsUpdatedAt } from "@/features/dashboard/domain";

describe("i18n formats config", () => {
  it("defines named UTC formats and no global timeZone", () => {
    expect(formats.dateTime.utcShortDate.timeZone).toBe("UTC");
    expect(formats.dateTime.utcLongDate.timeZone).toBe("UTC");
    expect(formats.dateTime.utcTime.timeZone).toBe("UTC");
    expect(formats.dateTime.utcTime.hourCycle).toBe("h23");
    expect("timeZone" in formats).toBe(false);
  });
});

describe("formatting English parity", () => {
  it("matches existing UTC short date output", () => {
    expect(formatUtcShortDate("2026-12-05T15:04:05Z", "en-GB")).toBe(
      "5 Dec 2026",
    );
  });

  it("matches existing UTC long date output", () => {
    expect(formatUtcLongDate("2026-12-05T15:04:05Z", "en-GB")).toBe(
      "5 December 2026",
    );
  });

  it("matches existing UTC counts HH:MM output", () => {
    expect(formatCountsUpdatedAtUtc("2026-12-05T09:41:00Z")).toBe("09:41");
    expect(formatCountsUpdatedAtUtc("2026-12-05T09:41:00Z")).toBe(
      existingCountsUpdatedAt("2026-12-05T09:41:00Z"),
    );
  });

  it("keeps relative time thresholds and English output byte-identical", () => {
    const now = new Date("2026-12-19T12:00:00Z");
    const cases: [string, string][] = [
      ["2026-12-19T11:59:30Z", "just now"],
      ["2026-12-19T11:59:00Z", "1 minute ago"],
      ["2026-12-19T11:58:59Z", "1 minute ago"],
      ["2026-12-19T11:00:00Z", "1 hour ago"],
      ["2026-12-19T10:59:59Z", "1 hour ago"],
      ["2026-12-18T12:00:00Z", "1 day ago"],
      ["2026-11-19T12:00:00Z", "19 Nov 2026"],
      ["2026-10-20T12:00:00Z", "20 Oct 2026"],
    ];

    for (const [value, expected] of cases) {
      const result = formatRelativeTime(value, now, "en-GB");
      const text = result.kind === "just-now" ? "just now" : result.text;
      expect(text).toBe(expected);
    }
  });

  it("formats browser-local saved-at parts with English parity", () => {
    const value = "2026-12-05T15:04:05Z";
    const date = new Date(value);
    const day = new Intl.DateTimeFormat("en-GB", {
      day: "numeric",
      month: "short",
    }).format(date);
    const time = new Intl.DateTimeFormat("en-GB", {
      hour: "2-digit",
      minute: "2-digit",
      hour12: false,
    }).format(date);
    expect(formatSavedAtLocalParts(value, "en-GB")).toEqual({ day, time });
    expect(formatSavedAtLocalParts("not-a-date", "en-GB")).toBeNull();
  });

  it("uses Intl.ListFormat with no Oxford comma for en-GB", () => {
    expect(formatList(["a", "b"], "en-GB")).toBe("a and b");
    expect(formatList(["a", "b", "c"], "en-GB")).toBe("a, b and c");
  });

  it("formats attachment sizes at the 1024-based boundaries", () => {
    expect(formatAttachmentSize(0)).toBe("0 B");
    expect(formatAttachmentSize(512)).toBe("512 B");
    expect(formatAttachmentSize(1024)).toBe("1 KB");
    expect(formatAttachmentSize(1536)).toBe("1.5 KB");
    expect(formatAttachmentSize(1024 * 1024)).toBe("1 MB");
    expect(formatAttachmentSize(1.5 * 1024 * 1024)).toBe("1.5 MB");
    expect(formatAttachmentSize(10 * 1024 * 1024)).toBe("10 MB");
  });

  it("rounds attachment sizes to one decimal, not just at boundaries", () => {
    expect(formatAttachmentSize(1.24 * 1024)).toBe("1.2 KB");
    expect(formatAttachmentSize(1.25 * 1024)).toBe("1.3 KB");
    expect(formatAttachmentSize(1.04 * 1024)).toBe("1 KB");
    expect(formatAttachmentSize(1.05 * 1024)).toBe("1.1 KB");
    expect(formatAttachmentSize(1.24 * 1024 * 1024)).toBe("1.2 MB");
    expect(formatAttachmentSize(1.25 * 1024 * 1024)).toBe("1.3 MB");
  });

  it("formats numbers/counts with Latin digits", () => {
    expect(formatCount(1234, "en-GB")).toBe("1,234");
    expect(formatNumber(1234.5, "en-GB", { maximumFractionDigits: 1 })).toBe(
      "1,234.5",
    );
  });

  it("formats the request-head day and month in UTC", () => {
    expect(formatUtcDayMonth("2026-12-01T09:05:00Z", "en-GB")).toBe(
      "1 December",
    );
  });

  it("resolves the just-now label and reuses Intl for the rest", () => {
    const now = new Date("2026-12-19T12:00:00Z");
    expect(
      formatRelativeTimeLabel("2026-12-19T11:59:30Z", "just now", "en-GB", now),
    ).toBe("just now");
    expect(
      formatRelativeTimeLabel("2026-12-19T11:00:00Z", "just now", "en-GB", now),
    ).toBe("1 hour ago");
  });
});

describe("formatting locale safety (ar-u-ca-gregory-nu-latn)", () => {
  const ar = "ar-u-ca-gregory-nu-latn";

  it("returns locale-formatted relative time without hardcoded English prose", () => {
    const now = new Date("2026-12-19T12:00:00Z");
    expect(formatRelativeTime("2026-12-19T11:59:30Z", now, ar)).toEqual({
      kind: "just-now",
    });

    const minutes = formatRelativeTime("2026-12-19T11:58:00Z", now, ar);
    expect(minutes.kind).toBe("minutes");
    if (minutes.kind === "minutes") {
      expect(minutes.text).toBe("قبل دقيقتين");
      expect(minutes.text).not.toMatch(/[٠-٩]/);
    }

    const absolute = formatRelativeTime("2026-10-20T12:00:00Z", now, ar);
    expect(absolute.kind).toBe("absolute");
    if (absolute.kind === "absolute") {
      expect(absolute.text).toContain("2026");
      expect(absolute.text).not.toMatch(/[٠-٩]/);
    }
  });

  it("returns localized saved-at parts without hardcoded English prose", () => {
    const parts = formatSavedAtLocalParts("2026-12-05T15:04:05Z", ar);
    expect(parts).not.toBeNull();
    expect(parts?.day).toContain("ديسمبر");
    expect(parts?.time).toMatch(/\d{2}:\d{2}/);
    expect(parts?.time).not.toMatch(/[٠-٩]/);
  });

  it("formats lists/dates/numbers in Arabic locale with Latin digits", () => {
    expect(formatList(["أ", "ب", "ج"], ar)).toBe("أ وب وج");
    expect(formatUtcShortDate("2026-12-05T15:04:05Z", ar)).toContain("2026");
    expect(formatUtcShortDate("2026-12-05T15:04:05Z", ar)).not.toMatch(/[٠-٩]/);
    expect(formatCount(1234, ar)).not.toMatch(/[٠-٩]/);
  });

  it("formats the request-head day and month and the just-now label", () => {
    const now = new Date("2026-12-19T12:00:00Z");
    expect(formatUtcDayMonth("2026-12-01T09:05:00Z", ar)).toContain("ديسمبر");
    expect(formatUtcDayMonth("2026-12-01T09:05:00Z", ar)).not.toMatch(/[٠-٩]/);
    expect(
      formatRelativeTimeLabel("2026-12-19T11:59:30Z", "الآن", ar, now),
    ).toBe("الآن");
  });
});
