import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { formatRelativeTime } from "../../../lib/time/relative-time";
import type { ThreadMessage } from "../queries";
import {
  QUEUE_PRIORITY,
  QUEUE_STATUS,
} from "../../tickets/components/queue-labels";
import { nextStatusesForStaff } from "../../tickets/domain/transitions";
import type { StaffTicketDetail } from "../../tickets/queries";
import {
  ASSIGNEE_UNASSIGNED,
  TICKET_PRIORITIES,
  type TicketStatus,
} from "../../tickets/schemas";
import { AssigneeControl } from "../components/assignee-control";
import { BackToQueue } from "../components/back-to-queue";
import { MessageEntry } from "../components/message-entry";
import { PriorityControl } from "../components/priority-control";
import { ReplyComposer } from "../components/reply-composer";
import { ReplyComposerExpired } from "../components/reply-composer-saved";
import { StaffClosedNotice } from "../components/staff-closed-notice";
import { StaffTicketFailure } from "../components/staff-ticket-failure";
import { StaffTicketHead } from "../components/staff-ticket-head";
import { StatusControl } from "../components/status-control";
import { TicketDetailsBody } from "../components/ticket-details-body";

const ADMIN_ID = "44444444-4444-4444-8444-444444444444";

const TICKET: StaffTicketDetail = {
  id: "11111111-1111-4111-8111-111111111111",
  number: 7,
  subject: "Invoice question",
  status: "waiting_for_customer",
  priority: "high",
  version: 1,
  createdAt: "2026-12-01T09:05:00.000Z",
  updatedAt: "2026-12-08T11:48:00.000Z",
  requester: { displayName: "Cara Customer", isDeleted: false },
  assignee: null,
};

function select(html: string, labelId: string): string {
  return (
    new RegExp(
      `<select[^>]*aria-labelledby="${labelId}"[^>]*>[\\s\\S]*?</select>`,
    ).exec(html)?.[0] ?? ""
  );
}

const REVIEW_HREF = "/o/acme/tickets/7";
const SIGN_IN_HREF = `/login?reason=session-expired&next=${encodeURIComponent(
  REVIEW_HREF,
)}`;

function statusOptions(status: TicketStatus) {
  return [status, ...nextStatusesForStaff(status)].map((value) => ({
    value,
    label: QUEUE_STATUS[value].label,
  }));
}

const PRIORITY_OPTIONS = TICKET_PRIORITIES.map((value) => ({
  value,
  label: QUEUE_PRIORITY[value].label,
}));

// The slots' real contents without the live half: the pure controls own every
// option and notice, so the details surface renders them server-side here and
// never the client wrappers.
function assigneeSlot(idPrefix: string) {
  return createElement(AssigneeControl, {
    idPrefix,
    value: ASSIGNEE_UNASSIGNED,
    currentAssignee: null,
    assignableStaff: [{ userId: ADMIN_ID, displayName: "Amir Admin" }],
    currentUserId: ADMIN_ID,
    role: "admin",
    reviewHref: REVIEW_HREF,
    signInHref: SIGN_IN_HREF,
  });
}

function statusSlot(idPrefix: string) {
  return createElement(StatusControl, {
    idPrefix,
    value: TICKET.status,
    options: statusOptions(TICKET.status),
    reviewHref: REVIEW_HREF,
    signInHref: SIGN_IN_HREF,
  });
}

function prioritySlot(idPrefix: string) {
  return createElement(PriorityControl, {
    idPrefix,
    value: TICKET.priority,
    options: PRIORITY_OPTIONS,
    reviewHref: REVIEW_HREF,
    signInHref: SIGN_IN_HREF,
  });
}

describe("P-10 internal note treatment", () => {
  it("labels an internal note in an inset bubble with the author in the time line", () => {
    const internal: ThreadMessage = {
      id: "22222222-2222-4222-8222-222222222222",
      body: "Triage note",
      createdAt: "2026-12-05T10:00:00.000Z",
      visibility: "internal",
      author: { displayName: "Ada Agent", isDeleted: false },
      attachments: [],
    };

    const html = renderToStaticMarkup(
      createElement(MessageEntry, { message: internal }),
    );

    expect(html).toContain("Internal note");
    expect(html).toContain("Only staff can see this");
    expect(html).toContain("Triage note");
    expect(html).toContain("Ada Agent");
    expect(html).toMatch(/Ada Agent[\s\S]*?<time/);
    expect(html).toContain("rounded-xl");
    expect(html).toContain("bg-surface-container");
    expect(html).not.toContain("border-b");
    expect(html).toContain("<svg");
    expect(html).toContain('dateTime="2026-12-05T10:00:00.000Z"');
    expect(html).toContain(
      `>${formatRelativeTime("2026-12-05T10:00:00.000Z")}</time>`,
    );
  });

  it("renders attachments below the body on public and internal entries", () => {
    const attachment = {
      id: "11111111-1111-4111-8111-111111111111",
      originalFilename: "triage.pdf",
      contentType: "application/pdf" as const,
      sizeBytes: 1536,
    };
    for (const visibility of ["public", "internal"] as const) {
      const html = renderToStaticMarkup(
        createElement(MessageEntry, {
          message: {
            id: "44444444-4444-4444-8444-444444444444",
            body: "Message with a file",
            createdAt: "2026-12-05T10:00:00.000Z",
            visibility,
            author: { displayName: "Ada Agent", isDeleted: false },
            attachments: [attachment],
          },
        }),
      );

      expect(html).toContain('aria-label="Download triage.pdf (1.5 KB)"');
      expect(html).toContain(
        'href="/api/attachments/11111111-1111-4111-8111-111111111111/download"',
      );
      expect(html.indexOf("Message with a file")).toBeLessThan(
        html.indexOf("Download triage.pdf (1.5 KB)"),
      );
    }
  });

  it("renders a public entry as a detached row with an initials avatar", () => {
    const publicMessage: ThreadMessage = {
      id: "33333333-3333-4333-8333-333333333333",
      body: "Public reply",
      createdAt: "2026-12-05T10:00:00.000Z",
      visibility: "public",
      author: { displayName: "Ada Agent", isDeleted: false },
      attachments: [],
    };

    const html = renderToStaticMarkup(
      createElement(MessageEntry, { message: publicMessage }),
    );

    expect(html).toContain("AA");
    expect(html).toContain('aria-hidden="true"');
    expect(html).toContain("rounded-full");
    expect(html).toContain("size-8");
    expect(html).toContain("bg-surface-container");
    expect(html).toContain("Ada Agent");
    expect(html).toContain("Public reply");
    expect(html).toContain("max-w-[660px]");
    expect(html).toContain('dateTime="2026-12-05T10:00:00.000Z"');
    expect(html).toContain(
      `>${formatRelativeTime("2026-12-05T10:00:00.000Z")}</time>`,
    );
    expect(html).not.toContain("Only staff can see this");
    expect(html).not.toContain("border-b");
  });
});

describe("P-10 staff head", () => {
  it("renders the subject h1, key, staff status vocabulary and absolute times", () => {
    const html = renderToStaticMarkup(
      createElement(StaffTicketHead, { ticket: TICKET }),
    );

    expect(html).toContain("<h1");
    expect(html).toContain("Invoice question");
    expect(html).toContain("TCK-7");
    expect(html).toContain("Waiting for customer");
    expect(html).toContain('dateTime="2026-12-01T09:05:00.000Z"');
    expect(html).toContain('dateTime="2026-12-08T11:48:00.000Z"');
  });
});

describe("P-10 ticket details", () => {
  it("renders the four facts with live assignee, priority and status slots", () => {
    const html = renderToStaticMarkup(
      createElement(TicketDetailsBody, {
        ticket: TICKET,
        idPrefix: "rail",
        assigneeControl: assigneeSlot("rail"),
        statusControl: statusSlot("rail"),
        priorityControl: prioritySlot("rail"),
      }),
    );

    for (const caption of ["Assignee", "Priority", "Status", "Requester"]) {
      expect(html).toContain(caption);
    }
    expect(html).toContain("Unassigned");
    expect(html).toContain("High");
    expect(html).toContain("Waiting for customer");
    expect(html).toContain("Cara Customer");

    // Assignee is live from S-06 on and priority/status from S-07 on.
    expect(html).not.toContain(
      "Changing the assignee arrives in a later release.",
    );
    expect(html).not.toContain('id="rail-assignee-reason"');
    expect(html).not.toContain(
      "Changing the priority arrives in a later release.",
    );
    expect(html).not.toContain(
      "Changing the status arrives in a later release.",
    );
    expect(html).not.toContain('id="rail-priority-reason"');
    expect(html).not.toContain('id="rail-status-reason"');

    const status = select(html, "rail-status-label");
    expect(status).not.toBe("");
    expect(status).not.toContain('disabled=""');
    expect(status).not.toContain("aria-describedby");
    expect(status.match(/<option/g)).toHaveLength(3);
    expect(status).toMatch(/<option[^>]*selected[^>]*>Waiting for customer/);

    const priority = select(html, "rail-priority-label");
    expect(priority).not.toBe("");
    expect(priority).not.toContain('disabled=""');
    expect(priority).not.toContain("aria-describedby");
    expect(priority.match(/<option/g)).toHaveLength(4);
    expect(priority).toMatch(/<option[^>]*selected[^>]*>High/);

    const assignee = select(html, "rail-assignee-label");
    expect(assignee).not.toBe("");
    expect(assignee).not.toContain('disabled=""');
    expect(assignee).toMatch(/<option[^>]*selected[^>]*>Unassigned/);
    expect(html).toContain('id="rail-assignee-label"');

    expect(html).not.toContain("Attachment");
    expect(html).not.toContain("History");
  });
});

describe("P-10 composer", () => {
  it("is one labelled tablist with an independent panel per visibility", () => {
    const html = renderToStaticMarkup(createElement(ReplyComposer));

    expect(html).toContain('role="tablist"');
    expect(html).toContain('aria-label="Reply"');
    expect(html).toContain('role="tab"');
    expect(html).toContain("Public reply");
    expect(html).toContain("Internal note");
    expect(html).toContain('id="reply-body-public"');
    expect(html).toContain('id="reply-body-internal"');
    expect(html).toContain('id="reply-panel-public"');
    expect(html).toContain('id="reply-panel-internal"');
    expect(html).toContain('aria-controls="reply-panel-public"');
    expect(html).toContain('aria-controls="reply-panel-internal"');
    expect(html).toContain("Write a reply");
    expect(html).toContain("Cancel");
    expect(html).toContain("Send reply");
    expect(html).toContain("Add files");
    expect(html).toContain("Up to 5 files, 10 MB each, 25 MB combined.");
    expect(html).toContain('id="reply-attachments-public-input"');
    expect(html).toContain('id="reply-attachments-internal-input"');
    expect(html).not.toContain('type="hidden"');
    expect(html).not.toContain('disabled=""');
  });

  it("is the thread's footer section with one action row and a phone-wide send", () => {
    const html = renderToStaticMarkup(createElement(ReplyComposer));

    expect(html).toContain("data-reply-composer");
    expect(html).toContain("border-t");
    expect(html).not.toContain("rounded-xl");
    expect(html).not.toContain("bg-card");
    expect(html).toContain("data-composer-actions");
    expect(html).toContain("max-sm:w-full");
    expect(html).toContain("pointer:coarse");
    expect(html.indexOf("Cancel")).toBeLessThan(html.indexOf("Send reply"));
  });

  it("holds send and cancel without changing the send label", () => {
    const html = renderToStaticMarkup(
      createElement(ReplyComposer, { held: true }),
    );
    const send =
      /<button[^>]*type="submit"[^>]*>[\s\S]*?<\/button>/.exec(html)?.[0] ?? "";
    const cancel =
      [...html.matchAll(/<button[^>]*>[\s\S]*?<\/button>/g)]
        .map((match) => match[0])
        .find((button) => button.includes("Cancel")) ?? "";

    expect(send).toContain('disabled=""');
    expect(send).toContain("Send reply");
    expect(send).not.toContain("Sending reply");
    expect(cancel).toContain("Cancel");
    expect(cancel).toContain('disabled=""');
    expect(html).not.toContain("aria-disabled");
  });

  it("renders a passed notice in the slot between the panels and actions", () => {
    const html = renderToStaticMarkup(
      createElement(ReplyComposer, {
        notice: createElement("span", { "data-testid": "notice" }, "Notice"),
      }),
    );

    expect(html).toContain('data-testid="notice"');
    expect(html.indexOf("Notice")).toBeGreaterThan(
      html.indexOf('id="reply-panel-internal"'),
    );
    expect(html.indexOf("Notice")).toBeLessThan(
      html.indexOf("data-composer-actions"),
    );
  });
});

describe("P-22 session expiry", () => {
  it("shows the preserved draft as a saved reply with both exits", () => {
    const html = renderToStaticMarkup(
      createElement(ReplyComposerExpired, {
        draft: "The reply that could not be sent.",
        signInHref:
          "/login?reason=session-expired&next=%2Fo%2Facme%2Ftickets%2F7",
        destinationHref: "/o/acme/tickets",
        destinationLabel: "Go to the queue",
      }),
    );

    expect(html).toContain("data-reply-expired");
    expect(html).toContain("Your session has expired");
    expect(html).toContain("Sign in again and try again.");
    expect(html).toContain("data-saved-reply");
    expect(html).toContain("Saved reply");
    expect(html).toContain("The reply that could not be sent.");
    expect(html).toContain(
      'href="/login?reason=session-expired&amp;next=%2Fo%2Facme%2Ftickets%2F7"',
    );
    expect(html).toContain('href="/o/acme/tickets"');
    expect(html).toContain("Go to the queue");
    expect(html).toContain("pointer-coarse:h-11");
    expect(html).not.toContain("textarea");
  });
});

describe("P-10 closed and failure states", () => {
  it("renders the pinned closed notice with the live reopen copy", () => {
    const html = renderToStaticMarkup(createElement(StaffClosedNotice));

    expect(html).toContain("data-staff-closed-notice");
    expect(html).toContain('aria-labelledby="staff-closed-title"');
    expect(html).toContain("This ticket is closed");
    expect(html).toContain("Reopen the ticket to reply.");
    expect(html).not.toContain("Reopening arrives in a later release.");
    expect(html).toContain('id="staff-closed-title"');
    expect(html).toContain('tabindex="-1"');
    expect(html).toContain("outline-none");
    expect(html).not.toContain("data-reply-composer");
  });

  it("renders the failure surface with a retry link", () => {
    const html = renderToStaticMarkup(
      createElement(StaffTicketFailure, {
        retryHref: "/o/acme/tickets/7?from=%2Fo%2Facme%2Ftickets",
      }),
    );

    expect(html).toContain("The ticket could not be loaded");
    expect(html).toContain("Nothing has changed. Try again.");
    expect(html).toContain("Try again");
    expect(html).toContain(
      'href="/o/acme/tickets/7?from=%2Fo%2Facme%2Ftickets"',
    );
  });

  it("renders the back link to the restored queue URL", () => {
    const html = renderToStaticMarkup(
      createElement(BackToQueue, { href: "/o/acme/tickets?status=open" }),
    );

    expect(html).toContain("Back to queue");
    expect(html).toContain('href="/o/acme/tickets?status=open"');
  });
});
