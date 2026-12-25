import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import type { StaffTicketDetail } from "@/features/tickets/queries";
import type { StaffRole } from "@/lib/permissions/roles";

vi.mock("@/features/tickets/actions", () => ({
  assignTicketAction: vi.fn(),
  updateTicketAction: vi.fn(),
}));

import {
  RailCloseTicketAction,
  StatusActionLive,
} from "@/features/conversations/components/status-action-live";
import {
  TicketRail,
  type AssignmentProps,
} from "@/features/conversations/components/ticket-details";

const ADMIN_ID = "44444444-4444-4444-8444-444444444444";
const REVIEW_HREF = "/o/acme/tickets/7?from=%2Fo%2Facme%2Ftickets";

const TICKET: StaffTicketDetail = {
  id: "11111111-1111-4111-8111-111111111111",
  number: 7,
  subject: "Invoice question",
  status: "open",
  priority: "normal",
  version: 2,
  createdAt: "2026-12-01T09:05:00.000Z",
  updatedAt: "2026-12-08T11:48:00.000Z",
  requester: {
    displayName: "Cara Customer",
    isDeleted: false,
    requestCount: 3,
  },
  assignee: null,
};

const ASSIGNMENT: AssignmentProps = {
  orgSlug: "acme",
  assignableStaff: [{ userId: ADMIN_ID, displayName: "Amir Admin" }],
  staffListFailed: false,
  currentUserId: ADMIN_ID,
  role: "admin" satisfies StaffRole,
  reviewHref: REVIEW_HREF,
};

function renderRail(ticket: StaffTicketDetail): string {
  return renderToStaticMarkup(
    createElement(TicketRail, { ticket, assignment: ASSIGNMENT }),
  );
}

describe("P-10 staff rail composition", () => {
  it("names every quiet Change control by its section and keeps requester email and History out", () => {
    const html = renderRail(TICKET);

    expect(html).toContain('aria-label="Change Assignee"');
    expect(html).toContain('aria-label="Change Priority"');
    expect(html).toContain('aria-label="Change Status"');
    expect(html).toContain('data-rail-change="assignee"');
    expect(html).toContain('data-rail-change="priority"');
    expect(html).toContain('data-rail-change="status"');
    expect(html.match(/>Change<\/button>/g)).toHaveLength(3);
    expect(html).not.toContain("Ticket history");
    expect(html).not.toContain("History");
    expect(html).not.toMatch(/[\w.-]+@[\w-]+\.[a-z]{2,}/i);
  });

  it("keeps the rail Close ticket form hidden until the ticket is resolved", () => {
    const open = renderRail(TICKET);
    expect(open).toContain("data-rail-close-ticket");
    expect(open).not.toContain(">Close ticket<");

    const resolved = renderRail({ ...TICKET, status: "resolved" });
    expect(resolved).toContain("data-rail-close-ticket");
    expect(resolved).toContain(">Close ticket<");
    expect(resolved).toContain('name="status"');
    expect(resolved).toContain('value="closed"');
  });

  it("renders no Change control on a closed rail", () => {
    const closed = renderRail({ ...TICKET, status: "closed" });

    expect(closed).not.toContain("data-rail-change");
    expect(closed).not.toContain(">Change</button>");
    expect(closed).not.toContain("Change Assignee");
    expect(closed).not.toContain(">Close ticket<");
    expect(closed).not.toContain("data-rail-editor");
  });
});

describe("P-10 status close actions", () => {
  const props = {
    orgSlug: "acme",
    ticketId: TICKET.id,
    version: TICKET.version,
    reviewHref: REVIEW_HREF,
  };

  it.each(["open", "in_progress", "waiting_for_customer"] as const)(
    "hides Close ticket while the status is %s",
    (status) => {
      for (const action of [StatusActionLive, RailCloseTicketAction]) {
        const html = renderToStaticMarkup(
          createElement(action, { ...props, status }),
        );
        expect(html).not.toContain(">Close ticket<");
        expect(html).not.toContain("<form");
      }
    },
  );

  it("shows the Close ticket form for a resolved ticket in both actions", () => {
    for (const action of [StatusActionLive, RailCloseTicketAction]) {
      const html = renderToStaticMarkup(
        createElement(action, { ...props, status: "resolved" }),
      );
      expect(html).toContain(">Close ticket<");
      expect(html).toContain("<form");
      expect(html).toContain('value="closed"');
      expect(html).toContain(`value="${TICKET.id}"`);
    }
  });
});
