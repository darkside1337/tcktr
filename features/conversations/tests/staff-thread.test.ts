import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { TicketHistoryEvent } from "@/features/audit/domain";
import { THREAD_ENTRY_FOCUS_SELECTOR } from "@/features/audit/components/thread-timeline";
import type { ThreadMessage } from "@/features/conversations/queries";
import { StaffThread } from "@/features/conversations/components/staff-thread";

const BASE_PROPS = {
  orgSlug: "northwind",
  ticketId: "11111111-1111-4111-8111-111111111111",
  events: [] as TicketHistoryEvent[],
};

function message(
  id: number,
  visibility: "public" | "internal" = "public",
  createdAt = "2026-12-05T12:00:00.000Z",
) {
  return {
    id: `message-${id}`,
    body: `Message ${id}`,
    createdAt,
    visibility,
    author: { displayName: "Ada Agent", isDeleted: false },
    attachments: [],
  } satisfies ThreadMessage;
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
  messages: ThreadMessage[];
  events?: TicketHistoryEvent[];
  hasMore?: boolean;
  nextCursor?: string | null;
}): string {
  return renderToStaticMarkup(
    createElement(StaffThread, {
      ...BASE_PROPS,
      events: props.events ?? [],
      hasMore: props.hasMore ?? false,
      nextCursor: props.nextCursor ?? null,
      messages: props.messages,
    }),
  );
}

describe("staff thread pagination", () => {
  it("renders the load-earlier control and messages in ascending order", () => {
    const messages = [message(1), message(2, "internal")];
    const html = render({
      messages,
      hasMore: true,
      nextCursor: "opaque-cursor",
    });

    expect(html).toContain("data-staff-thread");
    expect(html).toContain("data-load-earlier-messages");
    expect(html).toContain('aria-busy="false"');
    expect(html).toContain('aria-disabled="false"');
    expect(html).not.toMatch(/\sdisabled=/);
    expect(html).toContain("Load earlier messages");
    expect(html).toContain('aria-controls="staff-thread-list"');
    expect(html).toContain('role="status"');
    expect(html.match(/data-message-entry/g)).toHaveLength(2);
    expect(html.indexOf("Message 1")).toBeLessThan(html.indexOf("Message 2"));
  });

  it("omits the control on the final page", () => {
    const html = render({ messages: [message(1)] });

    expect(html).not.toContain("data-load-earlier-messages");
    expect(html.match(/data-message-entry/g)).toHaveLength(1);
  });
});

describe("staff thread event lines", () => {
  it("merges internal notes and events chronologically", () => {
    const html = render({
      messages: [
        message(1, "public", "2026-12-05T10:00:02.000Z"),
        message(2, "internal", "2026-12-05T10:00:04.000Z"),
      ],
      events: [
        event({
          id: "event-middle",
          eventType: "ticket.status_changed",
          fromStatus: "open",
          toStatus: "in_progress",
          createdAt: "2026-12-05T10:00:03.000Z",
        }),
      ],
    });

    const order = [
      "Message 1",
      "changed the status from Open to In progress",
      "Message 2",
    ].map((needle) => html.indexOf(needle));
    expect(order.every((index) => index >= 0)).toBe(true);
    expect([...order].sort((a, b) => a - b)).toEqual(order);
  });

  it("shows staff every ticket event with its full phrase and assignee names", () => {
    const html = render({
      messages: [message(1)],
      events: [
        event({
          id: "created",
          eventType: "ticket.created",
          actor: { kind: "user", name: "Cara Customer" },
        }),
        event({
          id: "assigned",
          eventType: "ticket.assigned",
          actor: { kind: "user", name: "Omar Owner" },
          assigneeNames: {
            from: null,
            to: { kind: "user", name: "Ada Agent" },
          },
        }),
        event({
          id: "unassigned",
          eventType: "ticket.unassigned",
          actor: { kind: "user", name: "Omar Owner" },
          assigneeNames: {
            from: { kind: "user", name: "Ada Agent" },
            to: null,
          },
        }),
        event({
          id: "priority",
          eventType: "ticket.priority_changed",
          fromPriority: "low",
          toPriority: "urgent",
        }),
        event({
          id: "status",
          eventType: "ticket.status_changed",
          fromStatus: "open",
          toStatus: "waiting_for_customer",
        }),
        event({
          id: "unknown",
          eventType: "ticket.something_new",
        }),
      ],
    });

    expect(html.match(/data-history-event/g)).toHaveLength(6);
    expect(html).toContain("Cara Customer");
    expect(html).toContain("created the ticket");
    expect(html).toContain("assigned the ticket to Ada Agent");
    expect(html).toContain("unassigned the ticket from Ada Agent");
    expect(html).toContain("changed the priority from Low to Urgent");
    expect(html).toContain(
      "changed the status from Open to Waiting for customer",
    );
    expect(html).toContain("updated the ticket");
  });

  it("keeps a contiguous newest suffix while older pages remain", () => {
    const messages = [
      message(1, "public", "2026-12-05T10:00:02.000Z"),
      message(2, "public", "2026-12-05T10:00:04.000Z"),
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

    const final = render({ messages, events });
    expect(final).toContain("changed the status from Open to In progress");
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
