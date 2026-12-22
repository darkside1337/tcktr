import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { PublicMessage } from "@/features/conversations/queries";
import type { TicketHistoryEvent } from "@/features/audit/domain";
import { THREAD_ENTRY_FOCUS_SELECTOR } from "@/features/audit/components/thread-timeline";
import { CustomerThread } from "@/features/tickets/components/customer-thread";

const BASE_PROPS = {
  orgSlug: "northwind",
  ticketId: "11111111-1111-4111-8111-111111111111",
  hasMore: false,
  nextCursor: null,
  events: [] as TicketHistoryEvent[],
};

function message(
  id: number,
  createdAt = "2026-12-05T12:00:00.000Z",
): PublicMessage {
  return {
    id: `message-${id}`,
    body: `Reply ${id}`,
    createdAt,
    author: { displayName: "Ada Agent", isDeleted: false },
    attachments: [],
  };
}

function event(
  overrides: Partial<TicketHistoryEvent> = {},
): TicketHistoryEvent {
  return {
    id: "event-1",
    eventType: "ticket.created",
    actor: { kind: "user", name: "Cara Customer" },
    fromStatus: null,
    toStatus: null,
    fromPriority: null,
    toPriority: null,
    assigneeNames: { from: null, to: null },
    createdAt: "2026-12-05T11:00:00.000Z",
    ...overrides,
  };
}

function render(props: {
  messages: PublicMessage[];
  events?: TicketHistoryEvent[];
  hasMore?: boolean;
  nextCursor?: string | null;
}): string {
  return renderToStaticMarkup(
    createElement(CustomerThread, {
      ...BASE_PROPS,
      events: props.events ?? [],
      hasMore: props.hasMore ?? false,
      nextCursor: props.nextCursor ?? null,
      messages: props.messages,
    }),
  );
}

describe("P-11 customer thread (phone latest-five window)", () => {
  it("renders the load-earlier control and every message when over five", () => {
    const messages = Array.from({ length: 7 }, (_, index) =>
      message(index + 1),
    );
    const html = render({ messages });

    expect(html).toContain("data-load-earlier-replies");
    expect(html).toContain('aria-disabled="false"');
    expect(html).not.toMatch(/\sdisabled=/);
    expect(html).toContain("Load earlier replies");
    expect(html).toContain('aria-expanded="false"');
    expect(html).toContain('aria-controls="customer-thread-list"');
    expect(html).toContain('data-revealed="false"');
    expect(html).toContain("nth-last-child(n+6)");
    // Server render keeps every entry in order; only the phone CSS
    // window hides the older ones until revealed.
    expect(html.match(/data-message-entry/g)).toHaveLength(7);
    expect(html.indexOf("Reply 1")).toBeLessThan(html.indexOf("Reply 7"));
  });

  it("renders a non-phone-only paging control when older pages exist", () => {
    const messages = Array.from({ length: 50 }, (_, index) =>
      message(index + 1),
    );
    const html = render({
      messages,
      hasMore: true,
      nextCursor: "opaque-cursor",
    });

    expect(html).toContain("data-load-earlier-replies");
    expect(html).toContain('aria-controls="customer-thread-list"');
    expect(html).not.toContain("shrink-0 md:hidden");
    expect(html.match(/data-message-entry/g)).toHaveLength(50);
  });

  it("renders no control at five or fewer messages", () => {
    const messages = Array.from({ length: 5 }, (_, index) =>
      message(index + 1),
    );
    const html = render({ messages });

    expect(html).not.toContain("data-load-earlier-replies");
    expect(html.match(/data-message-entry/g)).toHaveLength(5);
  });
});

describe("P-11 customer thread event lines", () => {
  it("merges messages and events chronologically", () => {
    const html = render({
      messages: [
        message(1, "2026-12-05T10:00:02.000Z"),
        message(2, "2026-12-05T10:00:04.000Z"),
      ],
      events: [
        event({
          id: "event-earliest",
          createdAt: "2026-12-05T10:00:01.000Z",
          eventType: "ticket.created",
        }),
        event({
          id: "event-middle",
          createdAt: "2026-12-05T10:00:03.000Z",
          eventType: "ticket.status_changed",
          fromStatus: "open",
          toStatus: "resolved",
        }),
        event({
          id: "event-latest",
          createdAt: "2026-12-05T10:00:05.000Z",
          eventType: "ticket.status_changed",
          fromStatus: "resolved",
          toStatus: "closed",
        }),
      ],
    });

    const order = [
      "created the request",
      "Reply 1",
      "changed the status from Open to Resolved",
      "Reply 2",
      "changed the status from Resolved to Closed",
    ].map((needle) => html.indexOf(needle));
    expect(order.every((index) => index >= 0)).toBe(true);
    expect([...order].sort((a, b) => a - b)).toEqual(order);
  });

  it("puts the message before the event on an equal timestamp", () => {
    const html = render({
      messages: [message(1, "2026-12-05T10:00:02.000Z")],
      events: [
        event({
          id: "event-tie",
          eventType: "ticket.status_changed",
          toStatus: "resolved",
          createdAt: "2026-12-05T10:00:02.000Z",
        }),
      ],
    });

    expect(html.indexOf("Reply 1")).toBeLessThan(
      html.indexOf("changed the status to Resolved"),
    );
  });

  it("counts merged entries for the phone latest-five window", () => {
    const messages = [message(1), message(2), message(3)];
    const events = [
      event({ id: "e1" }),
      event({ id: "e2" }),
      event({ id: "e3" }),
    ];
    // Three messages alone would not need the control; six merged entries do.
    expect(render({ messages })).not.toContain("data-load-earlier-replies");
    const merged = render({ messages, events });
    expect(merged).toContain("data-load-earlier-replies");
    expect(merged).toContain('aria-expanded="false"');
    expect(merged.match(/data-history-event/g)).toHaveLength(3);
  });

  it("keeps a contiguous newest suffix while older pages remain", () => {
    const messages = [
      message(1, "2026-12-05T10:00:02.000Z"),
      message(2, "2026-12-05T10:00:04.000Z"),
    ];
    const events = [
      event({
        id: "older-than-oldest-message",
        eventType: "ticket.status_changed",
        fromStatus: "open",
        toStatus: "in_progress",
        createdAt: "2026-12-05T10:00:01.000Z",
      }),
      event({
        id: "inside-window",
        eventType: "ticket.status_changed",
        fromStatus: "in_progress",
        toStatus: "resolved",
        createdAt: "2026-12-05T10:00:03.000Z",
      }),
    ];

    const windowed = render({ messages, events, hasMore: true });
    expect(windowed).not.toContain(
      "changed the status from Open to In progress",
    );
    expect(windowed).toContain(
      "changed the status from In progress to Resolved",
    );
    expect(windowed.match(/data-message-entry/g)).toHaveLength(2);

    // The final page shows every event, including the oldest.
    const final = render({ messages, events, hasMore: false });
    expect(final).toContain("changed the status from Open to In progress");
  });

  it("refuses non-allowlisted events for a customer at the line itself", () => {
    const html = render({
      messages: [message(1)],
      events: [
        event({
          id: "assigned",
          eventType: "ticket.assigned",
          actor: { kind: "user", name: "Ada Agent" },
          assigneeNames: {
            from: null,
            to: { kind: "user", name: "Secret Assignee" },
          },
          createdAt: "2026-12-05T10:00:01.000Z",
        }),
        event({
          id: "priority",
          eventType: "ticket.priority_changed",
          fromPriority: "low",
          toPriority: "urgent",
          createdAt: "2026-12-05T10:00:02.000Z",
        }),
        event({
          id: "visible",
          eventType: "ticket.status_changed",
          fromStatus: "open",
          toStatus: "resolved",
          createdAt: "2026-12-05T10:00:03.000Z",
        }),
      ],
    });

    expect(html.match(/data-history-event/g)).toHaveLength(1);
    expect(html).toContain('data-history-event="ticket.status_changed"');
    expect(html).not.toContain("assigned the ticket");
    expect(html).not.toContain("Secret Assignee");
    expect(html).not.toContain("changed the priority");
  });

  it("renders each event as a direct focusable li child", () => {
    const html = render({
      messages: [message(1)],
      events: [event({ id: "event-1" })],
    });

    expect(html).toMatch(
      /<li data-history-event="ticket.created" tabindex="-1"/,
    );
    expect(THREAD_ENTRY_FOCUS_SELECTOR).toBe(
      "[data-message-entry], [data-history-event]",
    );
    expect(html).toContain("data-message-entry");
    expect(html).toContain("data-history-event");
  });
});
