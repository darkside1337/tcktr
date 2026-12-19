import { describe, expect, it } from "vitest";
import {
  mergeThreadTimeline,
  type TicketHistoryEvent,
} from "@/features/audit/domain";
import {
  THREAD_ENTRY_FOCUS_SELECTOR,
  visibleThreadEntries,
} from "@/features/audit/components/thread-timeline";

function event(
  overrides: Partial<TicketHistoryEvent> = {},
): TicketHistoryEvent {
  return {
    id: "event-1",
    eventType: "ticket.status_changed",
    actorType: "user",
    actorName: "Ada Lovelace",
    fromStatus: "open",
    toStatus: "resolved",
    fromPriority: null,
    toPriority: null,
    assigneeNames: { from: null, to: null },
    createdAt: "2026-12-05T10:00:00.000Z",
    ...overrides,
  };
}

const message = (id: string, createdAt: string) => ({
  id,
  createdAt,
  body: `body-${id}`,
});

describe("THREAD_ENTRY_FOCUS_SELECTOR", () => {
  it("matches both entry kinds the load-earlier control can hand focus to", () => {
    expect(THREAD_ENTRY_FOCUS_SELECTOR).toBe(
      "[data-message-entry], [data-history-event]",
    );
  });
});

describe("visibleThreadEntries", () => {
  it("returns every merged entry when no older message pages remain", () => {
    const entries = visibleThreadEntries(
      [message("m1", "2026-12-05T10:00:02.000Z")],
      [
        event({ id: "e1", createdAt: "2026-12-05T10:00:01.000Z" }),
        event({ id: "e2", createdAt: "2026-12-05T10:00:03.000Z" }),
      ],
      false,
    );

    expect(entries.map((entry) => entry.id)).toEqual(["e1", "m1", "e2"]);
  });

  it("hides events older than the oldest loaded message while pages remain", () => {
    const entries = visibleThreadEntries(
      [message("m1", "2026-12-05T10:00:02.000Z")],
      [
        event({ id: "older", createdAt: "2026-12-05T10:00:01.000Z" }),
        event({ id: "newer", createdAt: "2026-12-05T10:00:03.000Z" }),
      ],
      true,
    );

    expect(entries.map((entry) => entry.id)).toEqual(["m1", "newer"]);
  });

  it("keeps the contiguous newest suffix from the oldest message", () => {
    const entries = visibleThreadEntries(
      [
        message("oldest", "2026-12-05T10:00:02.000Z"),
        message("newest", "2026-12-05T10:00:04.000Z"),
      ],
      [
        event({ id: "before-oldest", createdAt: "2026-12-05T10:00:01.000Z" }),
        event({ id: "between", createdAt: "2026-12-05T10:00:03.000Z" }),
        event({ id: "after-newest", createdAt: "2026-12-05T10:00:05.000Z" }),
      ],
      true,
    );

    expect(entries.map((entry) => entry.id)).toEqual([
      "oldest",
      "between",
      "newest",
      "after-newest",
    ]);
  });

  it("keeps an event tied with the oldest message (message sorts first)", () => {
    const entries = visibleThreadEntries(
      [message("m1", "2026-12-05T10:00:02.000Z")],
      [event({ id: "tied", createdAt: "2026-12-05T10:00:02.000Z" })],
      true,
    );

    expect(entries.map((entry) => [entry.kind, entry.id])).toEqual([
      ["message", "m1"],
      ["event", "tied"],
    ]);
  });

  it("returns the merged stream unchanged when no message anchors the suffix", () => {
    const events = [
      event({ id: "e1", createdAt: "2026-12-05T10:00:01.000Z" }),
      event({ id: "e2", createdAt: "2026-12-05T10:00:02.000Z" }),
    ];

    expect(
      visibleThreadEntries([], events, true).map((entry) => entry.id),
    ).toEqual(["e1", "e2"]);
  });

  it("returns nothing for an empty thread", () => {
    expect(visibleThreadEntries([], [], true)).toEqual([]);
    expect(visibleThreadEntries([], [], false)).toEqual([]);
  });

  it("does not mutate the input arrays", () => {
    const messages = [
      message("m2", "2026-12-05T10:00:03.000Z"),
      message("m1", "2026-12-05T10:00:01.000Z"),
    ];
    const events = [event({ id: "e1", createdAt: "2026-12-05T10:00:02.000Z" })];

    visibleThreadEntries(messages, events, true);

    expect(messages.map((entry) => entry.id)).toEqual(["m2", "m1"]);
    expect(events.map((entry) => entry.id)).toEqual(["e1"]);
  });

  it("agrees with mergeThreadTimeline when everything is visible", () => {
    const messages = [message("m1", "2026-12-05T10:00:02.000Z")];
    const events = [event({ id: "e1", createdAt: "2026-12-05T10:00:01.000Z" })];

    expect(visibleThreadEntries(messages, events, false)).toEqual(
      mergeThreadTimeline(messages, events),
    );
  });
});
