import { describe, expect, it, vi } from "vitest";

vi.mock("@/features/conversations/thread-actions", () => ({
  loadEarlierRepliesAction: vi.fn(),
}));

import {
  prependOlderMessages,
  reconcileInitialMessages,
  scrollTopAfterPrepend,
} from "@/features/conversations/components/use-thread-pagination";

type Row = { id: string };

function rows(...ids: number[]): Row[] {
  return ids.map((id) => ({ id: `message-${id}` }));
}

function ids(list: readonly Row[]): string[] {
  return list.map((row) => row.id);
}

describe("thread pagination reconciliation", () => {
  it("prepends only unseen older rows and keeps the current reference on a no-op", () => {
    const current = rows(11, 12, 13);
    const older = rows(8, 9, 10, 11, 12);

    expect(ids(prependOlderMessages(current, older))).toEqual([
      "message-8",
      "message-9",
      "message-10",
      "message-11",
      "message-12",
      "message-13",
    ]);

    const duplicateOnly = prependOlderMessages(current, rows(11, 12));
    expect(duplicateOnly).toBe(current);
  });

  it("merges an overlapping refresh even before older pages are loaded", () => {
    // Keeping the displaced oldest row and the original cursor means the
    // next older page still starts immediately before it.
    const current = rows(11, 12, 13);
    const result = reconcileInitialMessages({
      current,
      incoming: rows(12, 13, 14),
      initialHasMore: true,
      initialNextCursor: "cursor-12",
    });

    expect(result).toEqual({
      mode: "merge",
      messages: rows(11, 12, 13, 14),
    });
  });

  it("merges a refreshed overlapping page when older pages are already loaded", () => {
    const current = rows(1, 2, 3, 4, 5, 6);
    const result = reconcileInitialMessages({
      current,
      incoming: rows(5, 6, 7),
      initialHasMore: true,
      initialNextCursor: "cursor-5",
    });

    expect(result.messages).toEqual(rows(1, 2, 3, 4, 5, 6, 7));
    expect(result.messages[0]).toBe(current[0]);
    expect(result.messages.slice(0, 6)).toEqual(current);
  });

  it("merges a refresh that lands while an earlier-page load is in flight", () => {
    // The refresh drops message 11 from the newest window. The in-flight
    // page is bounded before message 11, so keeping 11 avoids a gap when it
    // prepends rows 1..10.
    const current = rows(11, 12, 13);
    const refreshed = reconcileInitialMessages({
      current,
      incoming: rows(12, 13, 14),
      initialHasMore: true,
      initialNextCursor: "cursor-12",
    });

    expect(refreshed).toEqual({
      mode: "merge",
      messages: rows(11, 12, 13, 14),
    });

    const merged = prependOlderMessages(refreshed.messages, rows(1, 2, 3));

    expect(ids(merged)).toEqual([
      "message-1",
      "message-2",
      "message-3",
      "message-11",
      "message-12",
      "message-13",
      "message-14",
    ]);
  });

  it("replaces when a refresh no longer overlaps the loaded pages", () => {
    const result = reconcileInitialMessages({
      current: rows(1, 2, 3, 4, 5, 6),
      incoming: rows(7, 8, 9),
      initialHasMore: true,
      initialNextCursor: "cursor-7",
    });

    expect(result).toEqual({
      mode: "replace",
      messages: rows(7, 8, 9),
      hasMore: true,
      nextCursor: "cursor-7",
    });
  });

  it("ignores an overlapping refresh that adds nothing", () => {
    const current = rows(1, 2, 3);
    const result = reconcileInitialMessages({
      current,
      incoming: rows(2, 3),
      initialHasMore: false,
      initialNextCursor: null,
    });

    expect(result.mode).toBe("merge");
    expect(result.messages).toBe(current);
  });

  it("computes the adjusted scroll position only when content grew", () => {
    const anchor = { scrollTop: 100, scrollHeight: 500 };

    expect(scrollTopAfterPrepend(anchor, 640)).toBe(240);
    expect(scrollTopAfterPrepend(anchor, 500)).toBeNull();
    expect(scrollTopAfterPrepend(anchor, 420)).toBeNull();
    expect(scrollTopAfterPrepend(null, 640)).toBeNull();
  });
});
