import { createElement, type ComponentProps } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { NotificationItem } from "@/features/notifications/components/notification-item";
import { NotificationPanel } from "@/features/notifications/components/notification-panel";
import type { NotificationDto } from "@/features/notifications/queries";

// P-18 is an overlay, not a route: these are the pure states the panel renders
// inside either shell (popover at desktop, sheet at 390). Interactive states
// (open/close, focus, mark read) are Playwright's in tests/e2e/notifications.

const HEADING = createElement(
  "h2",
  { className: "text-base font-semibold" },
  "Notifications",
);

function notification(
  overrides: Partial<NotificationDto> = {},
): NotificationDto {
  const createdAt = new Date(Date.now() - 5 * 60_000).toISOString();
  return {
    id: "11111111-1111-4111-8111-111111111111",
    type: "ticket.reply_public_staff",
    organizationId: "22222222-2222-4222-8222-222222222222",
    organizationName: "Northwind",
    ticketNumber: 7,
    href: "/o/northwind/tickets/7",
    createdAt,
    cursorCreatedAt: createdAt,
    readAt: null,
    ...overrides,
  };
}

function renderPanel(
  overrides: Partial<ComponentProps<typeof NotificationPanel>> = {},
): string {
  return renderToStaticMarkup(
    createElement(NotificationPanel, {
      title: HEADING,
      notifications: [],
      unreadCount: 0,
      status: "ready",
      ...overrides,
    }),
  );
}

function renderItem(overrides: Partial<NotificationDto> = {}): string {
  return renderToStaticMarkup(
    createElement(NotificationItem, { notification: notification(overrides) }),
  );
}

function titleTag(html: string): string {
  return /<span[^>]*data-notification-title[^>]*>/.exec(html)?.[0] ?? "";
}

describe("P-18 notification panel states", () => {
  it("renders the heading, the unread meta and mark-all while unread alerts exist", () => {
    const html = renderPanel({
      notifications: [notification()],
      unreadCount: 2,
      canMarkAll: true,
    });

    expect(html).toContain("Notifications");
    expect(html).toContain("2 unread");
    expect(html).toContain("Mark all as read");
    expect(html).toContain("New reply on TCK-7");
    expect(html).toContain("Northwind");
    expect(html).toContain('href="/o/northwind/tickets/7"');
    expect(html).toContain('aria-label="Alerts"');
    expect(html).toMatch(/<time[^>]*(?:dateTime|datetime)="[^"]+"/);
    expect(html).toContain("Alerts disappear when you leave an organisation.");
  });

  it("reads no unread alerts once every alert is read", () => {
    const html = renderPanel({
      notifications: [notification({ readAt: "2026-12-16T10:05:00.000Z" })],
      unreadCount: 0,
      canMarkAll: true,
    });

    expect(html).toContain("No unread alerts");
    expect(html).not.toContain("Mark all as read");
  });

  it("renders an unread alert with a dot and a medium title, a read alert with neither", () => {
    const unread = renderItem();
    expect(unread).toContain('data-unread="true"');
    expect(unread).toContain("data-unread-dot");
    expect(titleTag(unread)).toContain("font-medium");
    expect(titleTag(unread)).not.toContain("text-muted-foreground");

    const read = renderItem({ readAt: "2026-12-16T10:05:00.000Z" });
    expect(read).toContain('data-unread="false"');
    expect(read).not.toContain("data-unread-dot");
    expect(titleTag(read)).toContain("text-muted-foreground");
    expect(titleTag(read)).not.toContain("font-medium");
  });

  it("renders the empty panel", () => {
    const html = renderPanel();

    expect(html).toContain("You’re up to date");
    expect(html).toContain(
      "Alerts about your tickets and your access appear here.",
    );
  });

  it("renders the failure panel with a retry", () => {
    const html = renderPanel({ status: "error" });

    expect(html).toContain("Notifications could not be loaded");
    expect(html).toContain("Your alerts are unchanged. Nothing was lost.");
    expect(html).toContain("Try again");
  });

  it("announces one polite first load and marks the list busy", () => {
    const html = renderPanel({ status: "loading" });

    expect(html).toContain('aria-busy="true"');
    expect(html).toContain('aria-live="polite"');
    expect(html).toContain("Loading notifications");
  });

  it("renders mark all only inside an organisation route with unread alerts", () => {
    const insideOrg = renderPanel({
      notifications: [notification()],
      unreadCount: 1,
      canMarkAll: true,
    });
    expect(insideOrg).toContain("Mark all as read");

    const outsideOrg = renderPanel({
      notifications: [notification()],
      unreadCount: 1,
      canMarkAll: false,
    });
    expect(outsideOrg).not.toContain("Mark all as read");
  });

  it("hides mark all when only other organisations have unread alerts", () => {
    // The count and the list stay user-global; mark-all only clears the
    // current organisation. Cross-organisation unread alerts must not offer a
    // control whose action would change nothing.
    const html = renderPanel({
      notifications: [notification()],
      unreadCount: 5,
      canMarkAll: false,
    });

    expect(html).toContain("5 unread");
    expect(html).not.toContain("Mark all as read");
  });

  it("resolves every known type through the catalog with its ticket", () => {
    expect(renderItem({ type: "ticket.assigned", ticketNumber: 7 })).toContain(
      "You were assigned TCK-7",
    );
    expect(
      renderItem({ type: "ticket.reply_public_customer", ticketNumber: 3 }),
    ).toContain("New reply on TCK-3");
    expect(
      renderItem({ type: "ticket.reply_public_staff", ticketNumber: 3 }),
    ).toContain("New reply on TCK-3");
    expect(
      renderItem({ type: "ticket.status_changed", ticketNumber: 9 }),
    ).toContain("Status changed on TCK-9");
  });

  it("falls back to the generic title for an unknown type", () => {
    const html = renderItem({ type: "ticket.mystery", ticketNumber: 42 });

    expect(html).toContain('data-notification-kind="generic"');
    expect(html).toContain("Update on TCK-42");
    // The stored type is never rendered, translated or compared as English.
    expect(html).not.toContain("ticket.mystery");
  });

  it("keeps a ticket-less alert readable for known and unknown types", () => {
    expect(
      renderItem({ type: "ticket.assigned", ticketNumber: null }),
    ).toContain("You were assigned a ticket");
    expect(
      renderItem({ type: "ticket.reply_public_staff", ticketNumber: null }),
    ).toContain("New reply");
    expect(
      renderItem({ type: "ticket.status_changed", ticketNumber: null }),
    ).toContain("Ticket status changed");
    expect(
      renderItem({ type: "ticket.mystery", ticketNumber: null }),
    ).toContain("You have a new alert");
  });

  it("renders the organisation name as text, never HTML", () => {
    const html = renderItem({ organizationName: "<script>alert(1)</script>" });

    expect(html).not.toContain("<script>alert(1)</script>");
    expect(html).toContain("&lt;script&gt;alert(1)&lt;/script&gt;");
  });

  it("maps a known type to its own glyph", () => {
    const html = renderItem({ type: "ticket.assigned" });

    expect(html).toContain('data-notification-kind="ticket.assigned"');
    expect(html).not.toContain('data-notification-kind="generic"');
  });

  it("clamps a future timestamp to just now", () => {
    const html = renderItem({
      createdAt: new Date(Date.now() + 60 * 60_000).toISOString(),
    });

    expect(html).toContain("just now");
  });

  it("formats the timestamp through the shared relative-time layer", () => {
    const html = renderItem({
      createdAt: new Date(Date.now() - 5 * 60_000).toISOString(),
    });

    expect(html).toContain("5 minutes ago");
  });

  it("truncates the title rather than growing the row", () => {
    const html = renderItem();

    expect(titleTag(html)).toContain("truncate");
    expect(html).toContain("New reply on TCK-7");
  });
});
