import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { InlineNotice } from "@/components/shared/inline-notice";
import { Button, buttonVariants } from "@/components/ui/button";
import { formatRelativeTime } from "@/lib/time/relative-time";
import type { ThreadMessage } from "@/features/conversations/queries";
import { AttachmentHiddenInputs } from "@/features/attachments/components/attachment-hidden-inputs";
import type { AttachmentFileState } from "@/features/attachments/components/attachment-state";
import type { AttachmentSummary } from "@/features/attachments/schemas";
import {
  QUEUE_PRIORITY_KEYS,
  QUEUE_STATUS_KEYS,
} from "@/features/tickets/components/queue-labels";
import { nextStatusesForStaff } from "@/features/tickets/domain/transitions";
import type { StaffTicketDetail } from "@/features/tickets/queries";
import {
  ASSIGNEE_UNASSIGNED,
  TICKET_PRIORITIES,
  TICKET_STATUSES,
  type TicketStatus,
} from "@/features/tickets/schemas";
import { BackToRequests } from "@/features/tickets/components/back-to-requests";
import { RequestClosedNotice } from "@/features/tickets/components/request-closed-notice";
import { RequestStatusBadge } from "@/features/tickets/components/request-status-badge";
import { ResolvedWarning } from "@/features/tickets/components/resolved-warning";
import { TicketHead } from "@/features/tickets/components/ticket-head";
import { AssigneeControl } from "@/features/conversations/components/assignee-control";
import { BackToQueue } from "@/features/conversations/components/back-to-queue";
import { MessageEntry } from "@/features/conversations/components/message-entry";
import { PriorityControl } from "@/features/conversations/components/priority-control";
import { ReplyComposer } from "@/features/conversations/components/reply-composer";
import { ReplyComposerExpired } from "@/features/conversations/components/reply-composer-saved";
import { StaffClosedNotice } from "@/features/conversations/components/staff-closed-notice";
import { StaffTicketFailure } from "@/features/conversations/components/staff-ticket-failure";
import { StaffTicketHead } from "@/features/conversations/components/staff-ticket-head";
import { StatusControl } from "@/features/conversations/components/status-control";
import {
  TicketDetailsBody,
  TicketSummary,
} from "@/features/conversations/components/ticket-details-body";
import { createTestTranslator } from "@/tests/support/i18n";

const ADMIN_ID = "44444444-4444-4444-8444-444444444444";
const en = createTestTranslator("en-GB");

const TICKET: StaffTicketDetail = {
  id: "11111111-1111-4111-8111-111111111111",
  number: 7,
  subject: "Invoice question",
  status: "waiting_for_customer",
  priority: "high",
  version: 1,
  createdAt: "2026-12-01T09:05:00.000Z",
  updatedAt: "2026-12-08T11:48:00.000Z",
  requester: {
    displayName: "Cara Customer",
    isDeleted: false,
    requestCount: 3,
  },
  assignee: null,
};

// The radiogroup tiles each render one radio input. These helpers read the
// tile values, labels, checked tile and disabled tiles from the markup, in
// render order (the pattern status-states/assignee-states already use).
function radioInputs(html: string, name: string): string[] {
  return [
    ...html.matchAll(
      new RegExp(`<input[^>]*type="radio"[^>]*name="${name}"[^>]*>`, "g"),
    ),
  ].map((match) => match[0]);
}

function inputValue(input: string): string {
  return /value="([^"]*)"/.exec(input)?.[1] ?? "";
}

function tileLabels(html: string): string[] {
  return [...html.matchAll(/data-detail-choice-label[^>]*>([^<]*)</g)].map(
    (match) => match[1] ?? "",
  );
}

function checkedValue(inputs: string[]): string {
  const checked = inputs.find(
    (input) => /\bchecked=""?/.test(input) || /\schecked[\s>]/.test(input),
  );
  return checked ? inputValue(checked) : "";
}

function disabledValues(inputs: string[]): string[] {
  return inputs.filter((input) => /\bdisabled=""/.test(input)).map(inputValue);
}

const REVIEW_HREF = "/o/acme/tickets/7";
const SIGN_IN_HREF = `/login?reason=session-expired&next=${encodeURIComponent(
  REVIEW_HREF,
)}`;

// All five statuses render as tiles; only the current status and the staff
// transitions the SPEC table allows from it stay enabled. Every other tile
// is disabled, so an illegal transition can never be submitted.
function statusTileOptions(status: TicketStatus) {
  const allowed = new Set([status, ...nextStatusesForStaff(status)]);
  return TICKET_STATUSES.map((value) => ({
    value,
    label: en(QUEUE_STATUS_KEYS[value]),
    disabled: !allowed.has(value),
  }));
}

const PRIORITY_OPTIONS = TICKET_PRIORITIES.map((value) => ({
  value,
  label: en(QUEUE_PRIORITY_KEYS[value]),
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
    options: statusTileOptions(TICKET.status),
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

    expect(html).not.toContain("Internal note");
    expect(html).toContain("Only staff can see this");
    expect(html).toContain("Staff only");
    expect(html).toContain("max-md:hidden");
    expect(html).toContain("md:hidden");
    expect(html).toContain("Triage note");
    expect(html).toContain("Ada Agent");
    expect(html).toContain("lucide-lock");
    expect(html.indexOf("lucide-lock")).toBeLessThan(html.indexOf("Ada Agent"));
    expect(html).not.toContain("size-8");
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

      expect(html).toContain('aria-label="Download triage.pdf 1.5 KB"');
      expect(html).toContain(
        'href="/api/attachments/11111111-1111-4111-8111-111111111111/download"',
      );
      expect(html.indexOf("Message with a file")).toBeLessThan(
        html.indexOf("Download triage.pdf 1.5 KB"),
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
  it("renders the compact head with back, key, status dot and a Change status slot", () => {
    const html = renderToStaticMarkup(
      createElement(StaffTicketHead, {
        ticket: TICKET,
        backHref: "/o/acme/tickets?status=open",
        changeStatusAction: createElement(
          "button",
          { type: "button", "data-change-status": "" },
          "Change status",
        ),
      }),
    );

    expect(html).toContain("<h1");
    expect(html).toContain("Invoice question");
    expect(html).toContain("TCK-7");
    expect(html).toContain("Waiting for customer");
    expect(html).toContain("size-1.5");
    expect(html).toContain("bg-current");
    expect(html).toContain("Change status");
    expect(html).toContain("data-change-status");
    expect(html).toContain('href="/o/acme/tickets?status=open"');
    expect(html).toContain("Queue");
    expect(html).not.toContain("Back to queue");
    expect(html).not.toContain('dateTime="2026-12-01T09:05:00.000Z"');
    expect(html).not.toContain('dateTime="2026-12-08T11:48:00.000Z"');
    expect(html).not.toContain("Opened");
    expect(html).not.toContain("Updated");
    expect(html.indexOf("TCK-7")).toBeLessThan(html.indexOf("Change status"));
  });
});

describe("P-10 ticket details", () => {
  it("renders the four facts as radiogroup tiles with the requester PersonRow and no History", () => {
    const html = renderToStaticMarkup(
      createElement(TicketDetailsBody, {
        ticket: TICKET,
        idPrefix: "rail",
        assigneeControl: assigneeSlot("rail"),
        statusControl: statusSlot("rail"),
        priorityControl: prioritySlot("rail"),
      }),
    );

    // Rail order is Assignee, Priority, Status, then Requester.
    const captions = ["Assignee", "Priority", "Status", "Requester"];
    for (let index = 1; index < captions.length; index += 1) {
      expect(html.indexOf(`>${captions[index - 1]}<`)).toBeLessThan(
        html.indexOf(`>${captions[index]}<`),
      );
    }
    expect(html).not.toContain("<select");
    expect(html.match(/role="radiogroup"/g)).toHaveLength(3);
    expect(html).toContain('data-detail-radiogroup="status"');
    expect(html).toContain('data-detail-radiogroup="priority"');
    expect(html).toContain('data-detail-radiogroup="assigneeUserId"');
    expect(html).toContain('aria-labelledby="rail-status-label"');
    expect(html).toContain('aria-labelledby="rail-priority-label"');
    expect(html).toContain('id="rail-assignee-label"');
    // 11 tiles in rail order: assignee, priority, then the five statuses.
    expect(html.match(/<label data-detail-choice(?:=|[\s>])/g)).toHaveLength(
      11,
    );
    expect(tileLabels(html)).toEqual([
      "Unassigned",
      "Amir Admin",
      "Low",
      "Normal",
      "High",
      "Urgent",
      "Open",
      "In progress",
      "Waiting for customer",
      "Resolved",
      "Closed",
    ]);
    // Checked tile carries the secondary fill, on-surface border and tick.
    expect(html).toContain("border-on-surface");
    expect(html).toContain("bg-secondary");
    expect(html).toContain("lucide-check");

    const status = radioInputs(html, "status");
    expect(status.map(inputValue)).toEqual([...TICKET_STATUSES]);
    expect(checkedValue(status)).toBe("waiting_for_customer");
    // Only the current status and its legal staff transitions are enabled;
    // in_progress and closed from waiting_for_customer stay disabled.
    expect(disabledValues(status)).toEqual(["in_progress", "closed"]);

    const priority = radioInputs(html, "priority");
    expect(priority.map(inputValue)).toEqual([...TICKET_PRIORITIES]);
    expect(checkedValue(priority)).toBe("high");
    expect(disabledValues(priority)).toEqual([]);

    const assignee = radioInputs(html, "assigneeUserId");
    expect(assignee.map(inputValue)).toEqual([ASSIGNEE_UNASSIGNED, ADMIN_ID]);
    expect(checkedValue(assignee)).toBe(ASSIGNEE_UNASSIGNED);
    expect(disabledValues(assignee)).toEqual([]);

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

    // Requester PersonRow: initials avatar, name, then the request count.
    expect(html).toContain("CC");
    expect(html).toContain("Cara Customer");
    expect(html).toContain("3 requests");
    expect(html.indexOf("CC")).toBeLessThan(html.indexOf("Cara Customer"));
    expect(html.indexOf("Cara Customer")).toBeLessThan(
      html.indexOf("3 requests"),
    );

    // No attachments were passed, so no section; History stays absent (S-10).
    expect(html).not.toContain("data-ticket-attachments");
    expect(html).not.toContain('id="rail-attachments-label"');
    expect(html).not.toContain("History");
  });

  it("orders the sheet Status, Priority, Assignee and lists Attachments only when passed", () => {
    const attachment: AttachmentSummary = {
      id: "11111111-1111-4111-8111-111111111111",
      originalFilename: "invoice.pdf",
      contentType: "application/pdf",
      sizeBytes: 1536,
    };
    const render = (attachments?: AttachmentSummary[]) =>
      renderToStaticMarkup(
        createElement(TicketDetailsBody, {
          ticket: TICKET,
          idPrefix: "sheet",
          variant: "sheet",
          attachments,
          assigneeControl: assigneeSlot("sheet"),
          statusControl: statusSlot("sheet"),
          priorityControl: prioritySlot("sheet"),
        }),
      );

    const html = render([attachment]);
    expect(tileLabels(html)).toEqual([
      "Open",
      "In progress",
      "Waiting for customer",
      "Resolved",
      "Closed",
      "Low",
      "Normal",
      "High",
      "Urgent",
      "Unassigned",
      "Amir Admin",
    ]);
    expect(html.indexOf(">Status<")).toBeLessThan(html.indexOf(">Priority<"));
    expect(html.indexOf(">Priority<")).toBeLessThan(html.indexOf(">Assignee<"));
    expect(html.indexOf(">Assignee<")).toBeLessThan(
      html.indexOf(">Requester<"),
    );
    expect(html).toContain('id="sheet-attachments-label"');
    expect(html).toContain("Attachments");
    expect(html).toContain("data-ticket-attachments");
    expect(html).toContain(
      'href="/api/attachments/11111111-1111-4111-8111-111111111111/download"',
    );
    expect(html).toContain('aria-label="Download invoice.pdf 1.5 KB"');
    expect(html.indexOf(">Requester<")).toBeLessThan(
      html.indexOf('id="sheet-attachments-label"'),
    );
    expect(html).not.toContain("History");

    for (const attachments of [undefined, []] as (
      AttachmentSummary[] | undefined
    )[]) {
      const bare = render(attachments);
      expect(bare).not.toContain("data-ticket-attachments");
      expect(bare).not.toContain("Attachments");
      expect(bare).not.toContain("History");
    }
  });

  it("keeps the full Waiting for customer word and the filled urgent glyph in the summary strip", () => {
    const html = renderToStaticMarkup(
      createElement(TicketSummary, { ticket: TICKET }),
    );

    expect(html).toContain("data-ticket-summary");
    expect(html).toContain("Waiting for customer");
    expect(html).not.toContain("Waiting for …");
    // The status label wraps instead of ellipsising at phone width.
    const statusLabel =
      /<span class="([^"]*)">Waiting for customer<\/span>/.exec(html)?.[1] ??
      "";
    expect(statusLabel).not.toBe("");
    expect(statusLabel).not.toContain("truncate");
    expect(html).toContain(
      "grid-cols-[minmax(0,1.1fr)_minmax(0,0.8fr)_minmax(0,1.5fr)]",
    );
    // Dot plus word, dot first.
    expect(html.indexOf("size-1.5")).toBeLessThan(
      html.indexOf("Waiting for customer"),
    );

    const urgent = renderToStaticMarkup(
      createElement(TicketSummary, {
        ticket: { ...TICKET, priority: "urgent" },
      }),
    );
    expect(urgent).toContain("Urgent");
    expect(urgent).toContain("text-priority-urgent");
    expect(urgent).toContain('data-priority-glyph="urgent-filled-circle"');
    expect(urgent).toContain('fill="currentColor"');
    expect(urgent).not.toContain("lucide-alert-triangle");

    // A long assignee name wraps in full at phone width instead of
    // ellipsising, and the status label stays complete alongside it.
    const longAssignee = renderToStaticMarkup(
      createElement(TicketSummary, {
        ticket: {
          ...TICKET,
          assignee: {
            userId: "22222222-2222-4222-8222-222222222222",
            displayName: "Emma Hartley",
          },
        },
      }),
    );
    expect(longAssignee).toContain("Emma Hartley");
    const assigneeLabel =
      /<span ([^>]*)>Emma Hartley<\/span>/.exec(longAssignee)?.[1] ?? "";
    expect(assigneeLabel).not.toBe("");
    expect(assigneeLabel).not.toContain("truncate");
    expect(assigneeLabel).toContain("break-words");
    expect(longAssignee).toContain("min-h-6");
    const longStatusLabel =
      /<span class="([^"]*)">Waiting for customer<\/span>/.exec(
        longAssignee,
      )?.[1] ?? "";
    expect(longStatusLabel).not.toBe("");
    expect(longStatusLabel).not.toContain("truncate");
  });
});

describe("P-10 composer", () => {
  it("is one labelled tablist with an independent Message panel per visibility", () => {
    const html = renderToStaticMarkup(createElement(ReplyComposer));

    expect(html).toContain('role="tablist"');
    expect(html).toContain('aria-label="Reply"');
    expect(html).toContain('role="tab"');
    expect(html).toContain(">Reply</button>");
    expect(html).toContain(">Internal note</button>");
    expect(html).not.toContain("Public reply");
    expect(html).toContain('aria-selected="true"');
    expect(html).toContain('aria-selected="false"');
    expect(html).toContain('id="reply-body-public"');
    expect(html).toContain('id="reply-body-internal"');
    expect(html).toContain('id="reply-panel-public"');
    expect(html).toContain('id="reply-panel-internal"');
    expect(html).toContain('aria-controls="reply-panel-public"');
    expect(html).toContain('aria-controls="reply-panel-internal"');
    // Both panels carry the visible Message label and the frame placeholder.
    expect(
      html.match(/<label for="reply-body-(?:public|internal)"/g),
    ).toHaveLength(2);
    expect(html.match(/>Message<\/label>/g)).toHaveLength(2);
    expect(html.match(/placeholder="Write your message"/g)).toHaveLength(2);
    expect(html).not.toContain("Write a reply");
    expect(html).not.toContain("Cancel");
    expect(html).toContain("Send reply");
    // Staff footer: ghost Attach file on both mounted fields, no limits line.
    expect(html.match(/Attach file/g)).toHaveLength(2);
    expect(html).not.toContain("Add files");
    expect(html).not.toContain("25 MB in total");
    expect(html).not.toContain("25 MB combined");
    expect(html).toContain('data-variant="composer"');
    expect(html).toContain('id="reply-attachments-public-input"');
    expect(html).toContain('id="reply-attachments-internal-input"');
    // The pure composer carries no hidden attachmentIds inputs; the live
    // wrapper renders those from the active panel only (asserted below).
    expect(html).not.toContain('name="attachmentIds"');
    expect(html).not.toContain('disabled=""');
    // Inactive panel is hidden, active panel is not.
    expect(html).toMatch(
      /<div role="tabpanel" id="reply-panel-internal"[^>]*hidden=""/,
    );
    expect(html).not.toMatch(
      /<div role="tabpanel" id="reply-panel-public"[^>]*hidden=""/,
    );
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
    // One footer row on desktop: Attach file left, Send reply right, no Cancel.
    const actionsTag =
      /<div data-composer-actions="true" class="([^"]*)"/.exec(html)?.[1] ?? "";
    expect(actionsTag).toContain("md:flex-row");
    expect(actionsTag).toContain("md:justify-between");
    expect(html.indexOf("Attach file")).toBeLessThan(
      html.indexOf("Send reply"),
    );
    expect(html).not.toContain("Cancel");
  });

  it("holds send as a muted outline without changing its label, and holds attachments when disabled", () => {
    const html = renderToStaticMarkup(
      createElement(ReplyComposer, {
        held: true,
        attachmentsDisabled: true,
      }),
    );
    const send =
      /<button[^>]*type="submit"[^>]*>[\s\S]*?<\/button>/.exec(html)?.[0] ?? "";

    expect(send).toContain('disabled=""');
    expect(send).toContain("Send reply");
    expect(send).not.toContain("Sending reply");
    // Held variant: muted outline that stays muted when disabled.
    expect(send).toContain("text-muted-foreground");
    expect(send).toContain("border-input");
    expect(send).toContain("disabled:bg-transparent");
    expect(send).toContain("disabled:border-input");
    expect(send).not.toContain("bg-primary");
    expect(html).not.toContain("Cancel");
    expect(html).not.toContain("aria-disabled");
    // Both mounted file inputs are disabled while attachments are held.
    for (const id of [
      "reply-attachments-public-input",
      "reply-attachments-internal-input",
    ]) {
      const input =
        new RegExp(`<input[^>]*id="${id}"[^>]*>`).exec(html)?.[0] ?? "";
      expect(input).toContain('disabled=""');
    }
  });

  it("renders a passed notice above the tabs and panels, before the actions", () => {
    const html = renderToStaticMarkup(
      createElement(ReplyComposer, {
        notice: createElement("span", { "data-testid": "notice" }, "Notice"),
      }),
    );

    expect(html).toContain('data-testid="notice"');
    expect(html.indexOf("Notice")).toBeLessThan(html.indexOf('role="tablist"'));
    expect(html.indexOf("Notice")).toBeLessThan(
      html.indexOf('id="reply-panel-public"'),
    );
    expect(html.indexOf("Notice")).toBeLessThan(
      html.indexOf("data-composer-actions"),
    );
  });

  it("mounts both attachment fields in the footer but hides the inactive panel's field", () => {
    const uploaded = (key: string, name: string): AttachmentFileState => ({
      key,
      name,
      sizeBytes: 1536,
      status: "uploaded",
      progress: 100,
      loadedBytes: 1536,
      attachmentId: key,
    });
    const files = {
      public: [uploaded("pub-1", "public.pdf")],
      internal: [uploaded("int-1", "internal.pdf")],
    };
    const actionsOf = (html: string) =>
      html.slice(html.indexOf("data-composer-actions"));

    const publicActive = renderToStaticMarkup(
      createElement(ReplyComposer, { attachmentFiles: files }),
    );
    // Both uploaded rows are mounted in the footer, public first.
    expect(publicActive).toContain("public.pdf");
    expect(publicActive).toContain("internal.pdf");
    expect(publicActive).toContain("Uploaded");
    expect(publicActive.indexOf("public.pdf")).toBeLessThan(
      publicActive.indexOf("internal.pdf"),
    );
    // The hidden wrapper sits between the two footer fields: the internal
    // (inactive) field is the hidden one.
    const publicActions = actionsOf(publicActive);
    const hiddenAt = publicActions.indexOf('<div hidden="">');
    expect(hiddenAt).toBeGreaterThan(
      publicActions.indexOf('id="reply-attachments-public-input"'),
    );
    expect(hiddenAt).toBeLessThan(
      publicActions.indexOf('id="reply-attachments-internal-input"'),
    );

    const internalActive = renderToStaticMarkup(
      createElement(ReplyComposer, {
        active: "internal",
        attachmentFiles: files,
      }),
    );
    const internalActions = actionsOf(internalActive);
    // Now the hidden wrapper precedes even the public field (it is inactive).
    expect(internalActions.indexOf('<div hidden="">')).toBeLessThan(
      internalActions.indexOf('id="reply-attachments-public-input"'),
    );

    // The live wrapper feeds AttachmentHiddenInputs from the active panel's
    // uploaded ids only; the component renders exactly those hidden inputs.
    const hidden = renderToStaticMarkup(
      createElement(AttachmentHiddenInputs, { ids: ["pub-1"] }),
    );
    expect(hidden.match(/type="hidden"/g)).toHaveLength(1);
    expect(hidden).toContain('name="attachmentIds"');
    expect(hidden).toContain('value="pub-1"');
    expect(
      renderToStaticMarkup(createElement(AttachmentHiddenInputs, { ids: [] })),
    ).toBe("");
  });

  it("renders the conflict warning panel above the composer with a solid primary and a held Send", () => {
    const html = renderToStaticMarkup(
      createElement(ReplyComposer, {
        held: true,
        attachmentsDisabled: true,
        notice: createElement(
          InlineNotice,
          {
            tone: "error",
            panel: true,
            title: "This ticket changed while you were working",
            action: createElement(
              "a",
              {
                href: REVIEW_HREF,
                className: buttonVariants(),
                "data-reply-review": "",
              },
              "Review the latest",
            ),
          },
          "A teammate updated the ticket after you opened it. Review the latest before you send your reply.",
        ),
      }),
    );

    // Panel sits above the tablist, inside the composer section.
    expect(
      html.indexOf("This ticket changed while you were working"),
    ).toBeLessThan(html.indexOf('role="tablist"'));
    expect(html).toContain('role="alert"');
    expect(html).toContain("rounded-xl");
    expect(html).toContain("bg-muted");
    // Review the latest is the solid primary action.
    const review =
      /<a[^>]*data-reply-review[^>]*>[\s\S]*?<\/a>/.exec(html)?.[0] ?? "";
    expect(review).toContain("Review the latest");
    expect(review).toContain("bg-primary");
    expect(review).toContain(`href="${REVIEW_HREF}"`);
    // Send reply is held (muted outline, disabled) at the same time.
    const send =
      /<button[^>]*type="submit"[^>]*>[\s\S]*?<\/button>/.exec(html)?.[0] ?? "";
    expect(send).toContain('disabled=""');
    expect(send).toContain("text-muted-foreground");
    expect(send).toContain("disabled:bg-transparent");
    expect(send).not.toContain("bg-primary");
    expect(html).not.toContain("Cancel");
  });
});

describe("P-22 session expiry", () => {
  it("shows the preserved draft as a saved reply with both exits", () => {
    // Timezone-safe: the saved line renders in the local timezone, so
    // derive the expectation from the same instant in this environment.
    const savedDate = new Date("2026-12-08T12:41:00.000Z");
    const expectedSavedLine = `Saved ${new Intl.DateTimeFormat("en-GB", {
      day: "numeric",
      month: "short",
    }).format(savedDate)} at ${new Intl.DateTimeFormat("en-GB", {
      hour: "2-digit",
      minute: "2-digit",
      hour12: false,
    }).format(savedDate)}`;
    const html = renderToStaticMarkup(
      createElement(ReplyComposerExpired, {
        draft: "The reply that could not be sent.",
        savedAt: "2026-12-08T12:41:00.000Z",
        signInHref:
          "/login?reason=session-expired&next=%2Fo%2Facme%2Ftickets%2F7",
        destinationHref: "/o/acme/tickets",
        destinationLabel: "Go to the queue",
      }),
    );

    expect(html).toContain("data-reply-expired");
    expect(html).toContain("Your session ended");
    expect(html).not.toContain("Your session has expired");
    expect(html).toContain(
      "Sign in to send your reply. You will come back to this ticket.",
    );
    expect(html).not.toContain("Sign in again and try again.");
    expect(html).toContain("data-saved-reply");
    expect(html).toContain("Saved reply");
    expect(html).toMatch(/<h3[^>]*font-semibold[^>]*>Saved reply<\/h3>/);
    expect(html).toContain("Not sent");
    expect(html).toContain("This reply was saved when your session ended.");
    expect(html).toContain("hidden");
    expect(html).toContain("md:flex");
    expect(html).toContain(expectedSavedLine);
    expect(html).toContain('dateTime="2026-12-08T12:41:00.000Z"');
    expect(html).toContain("The reply that could not be sent.");
    expect(html).toContain(
      'href="/login?reason=session-expired&amp;next=%2Fo%2Facme%2Ftickets%2F7"',
    );
    expect(html).toContain('href="/o/acme/tickets"');
    expect(html).toContain("Go to the queue");
    expect(html).toContain("pointer-coarse:h-11");
    expect(html).not.toContain("textarea");

    // Without savedAt the saved line is omitted; the exits are unchanged.
    const bare = renderToStaticMarkup(
      createElement(ReplyComposerExpired, {
        draft: "Draft",
        signInHref: "/login",
        destinationHref: "/o/acme/tickets",
        destinationLabel: "Go to your requests",
      }),
    );
    expect(bare).toContain("Your session ended");
    expect(bare).toContain("Go to your requests");
    expect(bare).not.toContain(expectedSavedLine);

    // The customer request surface keeps the same English sentence as the
    // staff ticket surface; only the Arabic noun (request vs ticket) differs.
    const requestSurface = renderToStaticMarkup(
      createElement(ReplyComposerExpired, {
        surface: "request",
        draft: "Draft",
        signInHref: "/login",
        destinationHref: "/o/acme/tickets",
        destinationLabel: "Go to your requests",
      }),
    );
    expect(requestSurface).toContain(
      "Sign in to send your reply. You will come back to this ticket.",
    );
  });
});

describe("shared notice and held button contracts", () => {
  it("renders a warning panel InlineNotice with a solid primary action, keeping its role", () => {
    const html = renderToStaticMarkup(
      createElement(
        InlineNotice,
        {
          tone: "error",
          panel: true,
          title: "This ticket changed while you were working",
          action: createElement(
            "a",
            {
              href: REVIEW_HREF,
              className: buttonVariants(),
              "data-reply-review": "",
            },
            "Review the latest",
          ),
        },
        "A teammate updated the ticket after you opened it.",
      ),
    );

    expect(html).toContain('role="alert"');
    expect(html).toContain('data-tone="error"');
    expect(html).toContain("rounded-xl");
    expect(html).toContain("bg-muted");
    expect(html).toContain("bg-primary");
    expect(html).toContain("Review the latest");
    expect(html).toContain("data-reply-review");
    expect(html).toContain("This ticket changed while you were working");

    const warning = renderToStaticMarkup(
      createElement(InlineNotice, { tone: "warning", title: "Quiet" }),
    );
    expect(warning).toContain('role="status"');
  });

  it("renders the held Button variant as a muted outline without the default disabled fill", () => {
    const held = renderToStaticMarkup(
      createElement(
        Button,
        { type: "submit", variant: "held", disabled: true },
        "Send reply",
      ),
    );

    expect(held).toContain("Send reply");
    expect(held).toContain('disabled=""');
    expect(held).toContain("disabled:bg-transparent");
    expect(held).toContain("disabled:border-input");
    expect(held).toContain("text-muted-foreground");
    expect(held).not.toContain("disabled:bg-surface");

    const plain = renderToStaticMarkup(
      createElement(Button, { type: "submit", disabled: true }, "Send reply"),
    );
    expect(plain).toContain("disabled:bg-surface");
    expect(plain).toContain("bg-primary");
  });
});

describe("P-10 closed and failure states", () => {
  it("renders the pinned closed notice with responsive reopen copy and layout", () => {
    const html = renderToStaticMarkup(
      createElement(
        StaffClosedNotice,
        null,
        createElement(
          "form",
          null,
          createElement("button", { type: "submit" }, "Reopen ticket"),
        ),
      ),
    );

    expect(html).toContain("data-staff-closed-notice");
    expect(html).toContain('aria-labelledby="staff-closed-title"');
    expect(html).toContain("This ticket is closed");
    expect(html).toContain(
      "Customers and staff cannot reply until the ticket is reopened. Reopening returns it to the queue with its history intact.",
    );
    expect(html).toContain(
      "Customers and staff cannot reply. Reopening returns it to the queue with its history intact.",
    );
    expect(html).toContain("max-md:hidden");
    expect(html).toContain("md:hidden");
    expect(html).toContain("md:justify-between");
    expect(html).toContain("[&amp;_button]:max-md:w-full");
    expect(html).toContain("Reopen ticket");
    expect(html).not.toContain("Reopen the ticket to reply.");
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

    expect(html).toContain("Queue");
    expect(html).not.toContain("Back to queue");
    expect(html).toContain('href="/o/acme/tickets?status=open"');
  });
});

describe("P-11 parity surfaces referenced from P-10", () => {
  it("renders the customer head with My requests, inline key and dot badge, and a single Requested line", () => {
    const html = renderToStaticMarkup(
      createElement(TicketHead, {
        ticket: {
          id: "11111111-1111-4111-8111-111111111111",
          number: 7,
          subject: "Invoice question",
          status: "waiting_for_customer",
          version: 1,
          createdAt: "2026-12-01T09:05:00.000Z",
          updatedAt: "2026-12-08T11:48:00.000Z",
        },
        back: createElement(BackToRequests, { organizationSlug: "acme" }),
      }),
    );

    expect(html).toContain("My requests");
    expect(html).not.toContain("Back to your requests");
    expect(html).toContain('href="/o/acme/tickets"');
    expect(html).toContain("TCK-7");
    expect(html.indexOf("TCK-7")).toBeLessThan(
      html.indexOf("data-request-status-badge"),
    );
    expect(html.indexOf("data-request-status-badge")).toBeLessThan(
      html.indexOf("<h1"),
    );
    expect(html).toContain("<h1");
    expect(html).toContain("Invoice question");
    // Customer wording stays Waiting for you, as a dot plus word.
    expect(html).toContain("Waiting for you");
    expect(html).toContain("size-1.5");
    expect(html).toContain("bg-current");
    expect(html).toContain('aria-hidden="true"');
    // Single Requested line from createdAt only; no Opened/Updated metadata.
    expect(html).toContain("Requested ");
    expect(html).toContain("1 December");
    expect(html).toContain('dateTime="2026-12-01T09:05:00.000Z"');
    expect(html).not.toContain('dateTime="2026-12-08T11:48:00.000Z"');
    expect(html).not.toContain("Opened");
    expect(html).not.toContain("Updated");
  });

  it("renders the customer status badge as a transparent dot plus word pill", () => {
    const html = renderToStaticMarkup(
      createElement(RequestStatusBadge, { status: "waiting_for_customer" }),
    );

    expect(html).toContain("data-request-status-badge");
    expect(html).toContain("Waiting for you");
    expect(html).toContain("rounded-full");
    expect(html).toContain("size-1.5");
    expect(html).toContain("bg-current");
    expect(html).toContain("border-transparent");
    expect(html).toContain("bg-transparent");
    expect(html).toContain("text-status-waiting-for-customer");
    expect(html).not.toContain("border-current");
    expect(html).not.toContain("border-border");
  });

  it("renders the resolved warning as the frame sentence naming the organisation", () => {
    const html = renderToStaticMarkup(createElement(ResolvedWarning));

    expect(html).toContain("data-resolved-warning");
    expect(html).toContain(
      "Sending a reply reopens this request. Northwind will see it as open again.",
    );
    expect(html).not.toContain("Replying reopens this request");
    expect(html).not.toContain("Your reply moves it back to Open.");
    expect(html).toContain("<svg");

    const named = renderToStaticMarkup(
      createElement(ResolvedWarning, { organizationName: "Acme" }),
    );
    expect(named).toContain(
      "Sending a reply reopens this request. Acme will see it as open again.",
    );
  });

  it("renders the customer closed panel as one sentence with a Start a new request secondary", () => {
    const html = renderToStaticMarkup(
      createElement(RequestClosedNotice, {
        newRequestHref: "/o/acme/tickets/new",
      }),
    );

    expect(html).toContain("data-request-closed-notice");
    expect(html).toContain(
      "This request is closed. A member of the Northwind team can reopen it for you if you need more help.",
    );
    expect(html).toContain("Start a new request");
    expect(html).toContain('href="/o/acme/tickets/new"');
    expect(html).toContain("bg-secondary");
    expect(html).not.toContain("Staff can reopen it.");
    // No customer reopen affordance; reopening stays staff-only on P-10.
    expect(html).not.toContain("Reopen ticket");
    expect(html).not.toContain("data-request-composer");

    const bare = renderToStaticMarkup(createElement(RequestClosedNotice));
    expect(bare).toContain("This request is closed.");
    expect(bare).not.toContain("Start a new request");

    const named = renderToStaticMarkup(
      createElement(RequestClosedNotice, {
        organizationName: "Acme",
        newRequestHref: "/o/acme/tickets/new",
      }),
    );
    expect(named).toContain(
      "This request is closed. A member of the Acme team can reopen it for you if you need more help.",
    );
  });
});
