import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import {
  QUEUE_PRIORITY,
  QUEUE_PRIORITY_KEYS,
  QUEUE_STATUS,
  QUEUE_STATUS_KEYS,
} from "@/features/tickets/components/queue-labels";
import { nextStatusesForStaff } from "@/features/tickets/domain/transitions";
import type { StaffTicketDetail } from "@/features/tickets/queries";
import {
  ASSIGNEE_UNASSIGNED,
  TICKET_PRIORITIES,
  TICKET_STATUSES,
  type TicketPriority,
  type TicketStatus,
} from "@/features/tickets/schemas";
import type { AttachmentSummary } from "@/features/attachments/schemas";
import { AssigneeControl } from "@/features/conversations/components/assignee-control";
import { DetailChoice } from "@/features/conversations/components/detail-choice";
import { PriorityControl } from "@/features/conversations/components/priority-control";
import { StaffClosedNotice } from "@/features/conversations/components/staff-closed-notice";
import {
  StaffChangeStatusTrigger,
  type StaffChangeStatusTriggerProps,
} from "@/features/conversations/components/staff-change-status-trigger";
import { StatusControl } from "@/features/conversations/components/status-control";
import {
  TicketDetailsBody,
  TicketSummary,
} from "@/features/conversations/components/ticket-details-body";
import { createTestTranslator } from "@/tests/support/i18n";

const PREFIXES = ["rail", "sheet"] as const;
const en = createTestTranslator("en-GB");

const REVIEW_HREF = "/o/acme/tickets/7?from=%2Fo%2Facme%2Ftickets";
const SIGN_IN_HREF = `/login?reason=session-expired&next=${encodeURIComponent(
  REVIEW_HREF,
)}`;

const PRIORITY_CLOSED_REASON =
  "Priority cannot be changed while the ticket is closed.";
const FAILURE = {
  title: "The status could not be changed",
  body: "Nothing was changed. Try again.",
};
const PRIORITY_FAILURE = {
  title: "The priority could not be changed",
  body: "Nothing was changed. Try again.",
};
const CONFLICT = {
  title: "This ticket changed while you were working",
  body: "A teammate updated the ticket after you opened it. Review the latest before making changes.",
  action: "review-latest",
} as const;
const EXPIRED = {
  title: "Your session has expired. Sign in again and try again.",
  body: "",
  action: "sign-in",
} as const;

const ATTACHMENT: AttachmentSummary = {
  id: "77777777-7777-4777-8777-777777777777",
  originalFilename: "notes.pdf",
  contentType: "application/pdf",
  sizeBytes: 1536,
};

// React escapes text and attribute values; the copy assertions read the
// rendered text, never the entity-encoded bytes.
function text(html: string): string {
  return html
    .replaceAll("&#x27;", "'")
    .replaceAll("&quot;", '"')
    .replaceAll("&lt;", "<")
    .replaceAll("&gt;", ">")
    .replaceAll("&amp;", "&");
}

// The radiogroup tiles each render one radio input. These helpers read the
// tile values, the checked tile and the disabled tiles from the markup, in
// render order.
function radioInputs(html: string): string[] {
  return [...html.matchAll(/<input[^>]*type="radio"[^>]*>/g)].map(
    (match) => match[0],
  );
}

function tileValues(html: string): string[] {
  return radioInputs(html).map(
    (input) => /value="([^"]*)"/.exec(input)?.[1] ?? "",
  );
}

function tileLabels(html: string): string[] {
  return [...html.matchAll(/data-detail-choice-label[^>]*>([^<]*)</g)].map(
    (match) => text(match[1] ?? ""),
  );
}

function checkedValue(html: string): string {
  const checked = radioInputs(html).find(
    (input) => /\bchecked=""?/.test(input) || /\schecked[\s>]/.test(input),
  );
  return checked ? (/value="([^"]*)"/.exec(checked)?.[1] ?? "") : "";
}

function disabledValues(html: string): string[] {
  return radioInputs(html)
    .filter((input) => /\bdisabled=""/.test(input))
    .map((input) => /value="([^"]*)"/.exec(input)?.[1] ?? "");
}

function radiogroupTag(html: string): string {
  return /<div[^>]*role="radiogroup"[^>]*>/.exec(html)?.[0] ?? "";
}

// All five statuses render as tiles; only the current status and the staff
// transitions the SPEC table allows from it are enabled. Every other tile is
// disabled, so an illegal transition can never be submitted.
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

function renderStatus(
  overrides: Partial<Parameters<typeof StatusControl>[0]> = {},
): string {
  const idPrefix = overrides.idPrefix ?? "rail";
  const value = overrides.value ?? "waiting_for_customer";
  return renderToStaticMarkup(
    createElement(StatusControl, {
      idPrefix,
      value,
      options: statusTileOptions(value),
      reviewHref: REVIEW_HREF,
      signInHref: SIGN_IN_HREF,
      ...overrides,
    }),
  );
}

function renderPriority(
  overrides: Partial<Parameters<typeof PriorityControl>[0]> = {},
): string {
  const idPrefix = overrides.idPrefix ?? "rail";
  return renderToStaticMarkup(
    createElement(PriorityControl, {
      idPrefix,
      value: "high",
      options: PRIORITY_OPTIONS,
      reviewHref: REVIEW_HREF,
      signInHref: SIGN_IN_HREF,
      ...overrides,
    }),
  );
}

const BASE_TICKET: StaffTicketDetail = {
  id: "66666666-6666-4666-8666-666666666666",
  number: 7,
  subject: "Invoice question",
  status: "waiting_for_customer",
  priority: "high",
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

const CLOSED_TICKET: StaffTicketDetail = { ...BASE_TICKET, status: "closed" };

function renderBody(
  idPrefix: string,
  ticket: StaffTicketDetail,
  extra: {
    variant?: "rail" | "sheet";
    attachments?: AttachmentSummary[];
    closeAction?: React.ReactNode;
  } = {},
): string {
  return renderToStaticMarkup(
    createElement(TicketDetailsBody, {
      ticket,
      idPrefix,
      variant: extra.variant,
      attachments: extra.attachments,
      closeAction: extra.closeAction,
      assigneeControl: createElement(AssigneeControl, {
        idPrefix,
        value: ASSIGNEE_UNASSIGNED,
        currentAssignee: ticket.assignee,
        assignableStaff: [],
        currentUserId: "44444444-4444-4444-8444-444444444444",
        role: "admin",
        reviewHref: REVIEW_HREF,
        signInHref: SIGN_IN_HREF,
      }),
      statusControl: createElement(StatusControl, {
        idPrefix,
        value: ticket.status,
        options: statusTileOptions(ticket.status),
        reviewHref: REVIEW_HREF,
        signInHref: SIGN_IN_HREF,
      }),
      priorityControl: createElement(PriorityControl, {
        idPrefix,
        value: ticket.priority,
        options: PRIORITY_OPTIONS,
        closedReason:
          ticket.status === "closed" ? PRIORITY_CLOSED_REASON : undefined,
        reviewHref: REVIEW_HREF,
        signInHref: SIGN_IN_HREF,
      }),
    }),
  );
}

describe("P-10 detail choice tile", () => {
  it("renders a checked tile with the secondary fill, on-surface border and tick", () => {
    const html = renderToStaticMarkup(
      createElement(DetailChoice, {
        name: "rail-status",
        value: "open",
        label: "Open",
        checked: true,
      }),
    );

    expect(html).toContain("data-detail-choice");
    expect(html).toContain('type="radio"');
    expect(html).toContain('name="rail-status"');
    expect(html).toContain('value="open"');
    expect(html).toContain("checked");
    expect(html).toContain("bg-secondary");
    expect(html).toContain("border-on-surface");
    expect(html).toContain("lucide-check");
    expect(html).toContain(">Open<");
    expect(html).not.toContain("disabled");
  });

  it("wraps long labels instead of truncating them in the narrow rail tile", () => {
    const html = renderToStaticMarkup(
      createElement(DetailChoice, {
        name: "rail-status",
        value: "waiting_for_customer",
        label: "Waiting for customer",
        checked: true,
      }),
    );

    expect(html).toContain(">Waiting for customer<");
    const tile = /<label[^>]*class="([^"]*)"/.exec(html)?.[1] ?? "";
    expect(tile).toContain("min-h-11");
    expect(tile).not.toMatch(/(^|\s)h-11(\s|$)/);
    const labelSpan =
      /data-detail-choice-label[^>]*class="([^"]*)"/.exec(html)?.[1] ?? "";
    expect(labelSpan).not.toBe("");
    expect(labelSpan).toContain("break-words");
    expect(labelSpan).not.toContain("truncate");
  });

  it("renders a disabled tile that cannot be submitted", () => {
    const html = renderToStaticMarkup(
      createElement(DetailChoice, {
        name: "rail-status",
        value: "closed",
        label: "Closed",
        disabled: true,
      }),
    );

    expect(html).toContain('disabled=""');
    expect(html).toContain("text-disabled");
    expect(html).toContain("cursor-not-allowed");
    expect(html).not.toContain("lucide-check");
  });
});

describe("P-10 status control", () => {
  it("renders all five statuses as tiles with only current plus staff-allowed next enabled", () => {
    for (const idPrefix of PREFIXES) {
      for (const status of TICKET_STATUSES) {
        const html = renderStatus({
          idPrefix,
          value: status,
          options: statusTileOptions(status),
        });
        const group = radiogroupTag(html);
        const allowed = [status, ...nextStatusesForStaff(status)];
        const illegal = TICKET_STATUSES.filter(
          (value) => !allowed.includes(value),
        );

        expect(html).toContain("data-status-control");
        expect(group).toContain('role="radiogroup"');
        expect(group).toContain(`aria-labelledby="${idPrefix}-status-label"`);
        expect(group).not.toContain("aria-describedby");
        expect(tileValues(html)).toEqual([...TICKET_STATUSES]);
        expect(tileLabels(html)).toEqual(
          TICKET_STATUSES.map((value) => en(QUEUE_STATUS_KEYS[value])),
        );
        expect(checkedValue(html)).toBe(status);
        expect(disabledValues(html)).toEqual(illegal);
        for (const value of allowed) {
          expect(disabledValues(html)).not.toContain(value);
        }
      }

      const closed = renderStatus({
        idPrefix,
        value: "closed",
        options: statusTileOptions("closed"),
      });
      expect(checkedValue(closed)).toBe("closed");
      expect(disabledValues(closed)).toEqual([
        "in_progress",
        "waiting_for_customer",
        "resolved",
      ]);
      expect(disabledValues(closed)).not.toContain("open");
    }
  });

  it("renders notices from the action state and holds every tile on conflict", () => {
    const conflict = renderStatus({ error: CONFLICT, value: "in_progress" });

    expect(conflict).toContain(CONFLICT.title);
    expect(conflict).toContain(CONFLICT.body);
    expect(disabledValues(conflict)).toEqual([...TICKET_STATUSES]);
    expect(checkedValue(conflict)).toBe("in_progress");
    expect(text(conflict)).toContain(`href="${REVIEW_HREF}"`);
    expect(conflict).toContain(">Review the latest<");

    const failed = renderStatus({ error: FAILURE, value: "resolved" });

    expect(failed).toContain(FAILURE.title);
    expect(failed).toContain(FAILURE.body);
    // A plain failure keeps the legal tiles enabled; illegal tiles stay
    // disabled so a rejected transition is never submittable.
    expect(disabledValues(failed)).toEqual(
      TICKET_STATUSES.filter(
        (value) =>
          value !== "resolved" &&
          !nextStatusesForStaff("resolved").includes(value),
      ),
    );
    expect(checkedValue(failed)).toBe("resolved");
    expect(failed).not.toContain("Review the latest");
    expect(failed).not.toContain("Sign in");

    const expired = renderStatus({ error: EXPIRED });

    expect(expired).toContain(EXPIRED.title);
    expect(disabledValues(expired)).not.toContain("waiting_for_customer");
    expect(text(expired)).toContain(`href="${SIGN_IN_HREF}"`);
    expect(expired).toContain(">Sign in<");
    expect(expired).not.toContain("Review the latest");
  });

  it("marks the radiogroup busy while a change is pending without disabling tiles", () => {
    const html = renderStatus({ pending: true });

    expect(radiogroupTag(html)).toContain('aria-busy="true"');
    expect(disabledValues(html)).not.toContain("open");
  });

  it("keeps one persistent polite status and stays quiet on a no-op", () => {
    const announced = renderStatus({ announcement: "Status changed to Open" });

    expect(announced.match(/role="status" aria-live="polite"/g)).toHaveLength(
      1,
    );
    expect(announced).toContain(">Status changed to Open<");

    const noop = renderStatus();
    expect(noop).toMatch(
      /<p role="status" aria-live="polite" class="sr-only"><\/p>/,
    );
  });
});

describe("P-10 priority control", () => {
  it("offers all four priorities as tiles in the pinned order", () => {
    expect(Object.keys(QUEUE_PRIORITY)).toEqual([...TICKET_PRIORITIES]);

    for (const idPrefix of PREFIXES) {
      const html = renderPriority({ idPrefix });
      const group = radiogroupTag(html);

      expect(html).toContain("data-priority-control");
      expect(group).toContain('role="radiogroup"');
      expect(group).toContain(`aria-labelledby="${idPrefix}-priority-label"`);
      expect(group).not.toContain("aria-describedby");
      expect(tileValues(html)).toEqual(["low", "normal", "high", "urgent"]);
      expect(tileLabels(html)).toEqual(["Low", "Normal", "High", "Urgent"]);
      expect(checkedValue(html)).toBe("high");
      expect(disabledValues(html)).toEqual([]);
    }
  });

  it("disables every priority tile on closed with the reason id and omits it elsewhere", () => {
    for (const idPrefix of PREFIXES) {
      const closed = renderPriority({
        idPrefix,
        closedReason: PRIORITY_CLOSED_REASON,
      });
      const group = radiogroupTag(closed);

      expect(disabledValues(closed)).toEqual([...TICKET_PRIORITIES]);
      expect(group).toContain(`aria-describedby="${idPrefix}-priority-reason"`);
      expect(closed).toContain(`id="${idPrefix}-priority-reason"`);
      expect(text(closed)).toContain(PRIORITY_CLOSED_REASON);
      expect(checkedValue(closed)).toBe("high");

      const open = renderPriority({ idPrefix });

      expect(disabledValues(open)).toEqual([]);
      expect(open).not.toContain(`id="${idPrefix}-priority-reason"`);
      expect(open).not.toContain(PRIORITY_CLOSED_REASON);
    }
  });

  it("renders notices, holds conflict, resets value for retry and signs in", () => {
    const conflict = renderPriority({ error: CONFLICT, value: "urgent" });

    expect(conflict).toContain(CONFLICT.title);
    expect(conflict).toContain(CONFLICT.body);
    expect(disabledValues(conflict)).toEqual([...TICKET_PRIORITIES]);
    expect(checkedValue(conflict)).toBe("urgent");
    expect(text(conflict)).toContain(`href="${REVIEW_HREF}"`);
    expect(conflict).toContain(">Review the latest<");

    const failed = renderPriority({
      error: PRIORITY_FAILURE,
      value: "normal",
    });

    expect(failed).toContain(PRIORITY_FAILURE.title);
    expect(failed).toContain(PRIORITY_FAILURE.body);
    expect(disabledValues(failed)).toEqual([]);
    expect(checkedValue(failed)).toBe("normal");

    const expired = renderPriority({ error: EXPIRED, value: "urgent" });

    expect(expired).toContain(EXPIRED.title);
    expect(text(expired)).toContain(`href="${SIGN_IN_HREF}"`);
    expect(expired).toContain(">Sign in<");
    expect(disabledValues(expired)).toEqual([]);
    expect(checkedValue(expired)).toBe("urgent");
  });

  it("marks the radiogroup busy while pending and keeps one polite status", () => {
    const pending = renderPriority({ pending: true });

    expect(radiogroupTag(pending)).toContain('aria-busy="true"');
    expect(disabledValues(pending)).toEqual([]);

    const announced = renderPriority({
      announcement: "Priority changed to Urgent",
    });

    expect(announced.match(/role="status" aria-live="polite"/g)).toHaveLength(
      1,
    );
    expect(announced).toContain(">Priority changed to Urgent<");

    const noop = renderPriority();
    expect(noop).toMatch(
      /<p role="status" aria-live="polite" class="sr-only"><\/p>/,
    );
    expect(noop).not.toContain("Priority changed to");
  });
});

describe("P-10 ticket details slots, captions and order", () => {
  it("owns every caption id once and renders both live slots", () => {
    for (const idPrefix of PREFIXES) {
      const body = renderBody(idPrefix, BASE_TICKET);

      for (const [name, label] of [
        ["assignee", "Assignee"],
        ["priority", "Priority"],
        ["status", "Status"],
        ["requester", "Requester"],
      ] as const) {
        expect(body.split(`id="${idPrefix}-${name}-label"`)).toHaveLength(2);
        expect(body).toContain(label);
      }
      expect(body).toContain(`aria-labelledby="${idPrefix}-assignee-label"`);
      expect(body).toContain(`aria-labelledby="${idPrefix}-priority-label"`);
      expect(body).toContain(`aria-labelledby="${idPrefix}-status-label"`);
      expect(body).not.toContain(`id="${idPrefix}-status-reason"`);
      expect(body).not.toContain(`id="${idPrefix}-priority-reason"`);
      expect(body).not.toContain(PRIORITY_CLOSED_REASON);
      expect(body).not.toContain(
        "Changing the priority arrives in a later release.",
      );
      expect(body).not.toContain(
        "Changing the status arrives in a later release.",
      );
      expect(body).not.toContain("History");
    }
  });

  it("orders the rail Assignee, Priority, Status and the sheet Status, Priority, Assignee", () => {
    const rail = renderBody("rail", BASE_TICKET, { variant: "rail" });
    const railOrder = ["assignee", "priority", "status", "requester"].map(
      (name) => rail.indexOf(`id="rail-${name}-label"`),
    );
    expect(railOrder).toEqual([...railOrder].sort((a, b) => a - b));

    const sheet = renderBody("sheet", BASE_TICKET, { variant: "sheet" });
    const sheetOrder = ["status", "priority", "assignee", "requester"].map(
      (name) => sheet.indexOf(`id="sheet-${name}-label"`),
    );
    expect(sheetOrder).toEqual([...sheetOrder].sort((a, b) => a - b));

    // The default variant keeps the rail order for existing callers.
    const fallback = renderBody("rail", BASE_TICKET);
    const fallbackOrder = ["assignee", "priority", "status"].map((name) =>
      fallback.indexOf(`id="rail-${name}-label"`),
    );
    expect(fallbackOrder).toEqual([...fallbackOrder].sort((a, b) => a - b));
  });

  it("renders exactly one priority reason id on closed and keeps Open enabled in the sheet", () => {
    for (const idPrefix of PREFIXES) {
      const body = renderBody(idPrefix, CLOSED_TICKET, { variant: "sheet" });
      const reasonIds = body.match(
        new RegExp(`id="${idPrefix}-priority-reason"`, "g"),
      );

      expect(reasonIds).toHaveLength(1);
      expect(body).toContain(PRIORITY_CLOSED_REASON);
      expect(body.match(new RegExp(PRIORITY_CLOSED_REASON, "g"))).toHaveLength(
        1,
      );
      expect(body).not.toContain(`id="${idPrefix}-status-reason"`);
      expect(body).not.toContain(
        `aria-describedby="${idPrefix}-status-reason"`,
      );

      // Every priority tile is disabled on closed; the status tiles keep the
      // current Closed checked and only Open (the staff-legal next) enabled.
      const priorityTiles = [
        ...body.matchAll(/<input[^>]*name="priority"[^>]*>/g),
      ].map((match) => match[0]);
      expect(priorityTiles).toHaveLength(4);
      for (const tile of priorityTiles) {
        expect(tile).toContain('disabled=""');
      }

      expect(checkedValue(body)).toBe("closed");
      expect(body).toContain('value="open"');
      const openTile = radioInputs(body).find((input) =>
        input.includes('value="open"'),
      );
      expect(openTile).not.toContain('disabled=""');
      const resolvedTile = radioInputs(body).find((input) =>
        input.includes('value="resolved"'),
      );
      expect(resolvedTile).toContain('disabled=""');
    }
  });

  it("renders the requester with initials, name and trailing request count", () => {
    const body = renderBody("rail", BASE_TICKET);

    expect(body).toContain("Cara Customer");
    expect(body).toContain(">CC<");
    expect(body).toContain(">3 requests<");
    // Email is unavailable under SPEC §8.1/RLS and is never rendered.
    expect(body).not.toContain("@");

    const single: StaffTicketDetail = {
      ...BASE_TICKET,
      requester: {
        displayName: "Cara Customer",
        isDeleted: false,
        requestCount: 1,
      },
    };
    const singleBody = renderBody("rail", single);
    expect(singleBody).toContain(">1 request<");
    expect(singleBody).not.toContain("1 requests");

    const unknown: StaffTicketDetail = {
      ...BASE_TICKET,
      requester: { displayName: "Cara Customer", isDeleted: false },
    };
    expect(renderBody("rail", unknown)).not.toContain("requests<");
  });

  it("lets a long requester name wrap in the rail instead of truncating", () => {
    const longName: StaffTicketDetail = {
      ...BASE_TICKET,
      requester: {
        displayName: "Emma Hartley Longername",
        isDeleted: false,
        requestCount: 3,
      },
    };
    const body = renderBody("rail", longName);

    expect(body).toContain("Emma Hartley Longername");
    const nameSpan =
      /<span ([^>]*)>Emma Hartley Longername<\/span>/.exec(body)?.[1] ?? "";
    expect(nameSpan).not.toBe("");
    expect(nameSpan).toContain("break-words");
    expect(nameSpan).not.toContain("truncate");
  });

  it("auto-isolates a mixed-script requester name but not the Deleted User label", () => {
    const mixed: StaffTicketDetail = {
      ...BASE_TICKET,
      requester: {
        displayName: "سارة Sara",
        isDeleted: false,
        requestCount: 2,
      },
    };
    const body = renderBody("rail", mixed);

    const nameAttrs = /<span ([^>]*)>سارة Sara<\/span>/.exec(body)?.[1] ?? "";
    expect(nameAttrs).toContain('dir="auto"');
    expect(nameAttrs).toContain("[unicode-bidi:isolate]");
    // The initials avatar is a separate LTR-neutral chip, never inside the
    // auto-direction name span.
    const avatar = /<span aria-hidden="true" class="[^"]*">سS<\/span>/.exec(
      body,
    )?.[0];
    expect(avatar).toBeDefined();
    expect(avatar).not.toContain("dir=");

    const deleted: StaffTicketDetail = {
      ...BASE_TICKET,
      requester: { displayName: "Cara Customer", isDeleted: true },
    };
    const deletedBody = renderBody("rail", deleted);
    expect(deletedBody).toContain("Deleted User");
    const fallbackAttrs =
      /<span ([^>]*)>Deleted User<\/span>/.exec(deletedBody)?.[1] ?? "";
    expect(fallbackAttrs).not.toBe("");
    expect(fallbackAttrs).not.toContain('dir="auto"');
  });

  it("renders a deleted assignee through the catalog, keeping English and initials", () => {
    const deleted: StaffTicketDetail = {
      ...BASE_TICKET,
      assignee: {
        userId: "55555555-5555-4555-8555-555555555555",
        displayName: "Deleted User",
        isDeleted: true,
      },
    };
    const body = renderBody("rail", deleted);

    expect(body).toContain("Deleted User");
    const labelAttrs =
      /<span ([^>]*)>Deleted User<\/span>/.exec(body)?.[1] ?? "";
    expect(labelAttrs).not.toBe("");
    expect(labelAttrs).not.toContain('dir="auto"');

    // The summary value's initials chip follows the rendered label, so
    // English keeps "DU".
    const summary = renderToStaticMarkup(
      createElement(TicketSummary, { ticket: deleted }),
    );
    expect(summary).toContain("Deleted User");
    expect(summary).toMatch(/>DU<\/span>/);
  });

  it("renders the attachments section below the requester only when attachments exist", () => {
    const withFiles = renderBody("rail", BASE_TICKET, {
      attachments: [ATTACHMENT],
    });

    expect(withFiles).toContain('id="rail-attachments-label"');
    expect(withFiles).toContain(">Attachments<");
    expect(withFiles).toContain("data-ticket-attachments");
    expect(withFiles).toContain("notes.pdf");
    expect(withFiles).toContain('aria-label="Download notes.pdf 1.5 KB"');
    expect(withFiles).toContain(
      `href="/api/attachments/${ATTACHMENT.id}/download"`,
    );
    expect(withFiles.indexOf('id="rail-requester-label"')).toBeLessThan(
      withFiles.indexOf('id="rail-attachments-label"'),
    );
    expect(withFiles).not.toContain("History");

    for (const attachments of [undefined, []] as (
      AttachmentSummary[] | undefined
    )[]) {
      const without = renderBody("rail", BASE_TICKET, { attachments });
      expect(without).not.toContain("data-ticket-attachments");
      expect(without).not.toContain('id="rail-attachments-label"');
      expect(without).not.toContain("notes.pdf");
    }
  });

  it("renders the close action slot inside the status fact, before the requester", () => {
    const body = renderBody("rail", BASE_TICKET, {
      variant: "rail",
      closeAction: createElement(
        "button",
        { type: "button", "data-rail-close-ticket": "" },
        "Close ticket",
      ),
    });

    expect(body).toContain("data-rail-close-ticket");
    expect(body).toContain(">Close ticket<");
    expect(body.indexOf('id="rail-status-label"')).toBeLessThan(
      body.indexOf("data-rail-close-ticket"),
    );
    expect(body.indexOf("data-rail-close-ticket")).toBeLessThan(
      body.indexOf('id="rail-requester-label"'),
    );
  });
});

describe("P-10 ticket summary strip", () => {
  it("keeps the full Waiting for customer status unwrapped by truncation at phone width", () => {
    const ticket: StaffTicketDetail = {
      ...BASE_TICKET,
      assignee: {
        userId: "22222222-2222-4222-8222-222222222222",
        displayName: "Ada Agent",
      },
    };
    const html = renderToStaticMarkup(createElement(TicketSummary, { ticket }));

    expect(html).toContain("data-ticket-summary");
    expect(html).toContain("Waiting for customer");
    expect(html).toContain(
      "grid-cols-[minmax(0,1.1fr)_minmax(0,0.8fr)_minmax(0,1.5fr)]",
    );
    const statusLabel =
      /<span class="([^"]*)">Waiting for customer<\/span>/.exec(html)?.[1];
    expect(statusLabel).toBeDefined();
    expect(statusLabel).not.toContain("truncate");
  });

  it("keeps the summary band's avatar initials outside the auto-direction name", () => {
    const ticket: StaffTicketDetail = {
      ...BASE_TICKET,
      assignee: {
        userId: "22222222-2222-4222-8222-222222222222",
        displayName: "سامي Sami",
      },
    };
    const html = renderToStaticMarkup(createElement(TicketSummary, { ticket }));

    const group = /<span class="flex min-h-6[^"]*"[^>]*>/.exec(html)?.[0] ?? "";
    expect(group).not.toBe("");
    expect(group).not.toContain("dir=");
    const avatar = /<span aria-hidden="true" class="[^"]*">سS<\/span>/.exec(
      html,
    )?.[0];
    expect(avatar).toBeDefined();
    expect(avatar).not.toContain("dir=");
    const nameAttrs = /<span ([^>]*)>سامي Sami<\/span>/.exec(html)?.[1] ?? "";
    expect(nameAttrs).toContain('dir="auto"');
    expect(nameAttrs).toContain("[unicode-bidi:isolate]");

    const unassignedHtml = renderToStaticMarkup(
      createElement(TicketSummary, { ticket: BASE_TICKET }),
    );
    const unassignedAttrs =
      /<span ([^>]*)>Unassigned<\/span>/.exec(unassignedHtml)?.[1] ?? "";
    expect(unassignedAttrs).not.toBe("");
    expect(unassignedAttrs).not.toContain('dir="auto"');
  });
});

describe("P-10 staff change-status trigger", () => {
  it("renders the secondary Change status button for the head slot", () => {
    const props: StaffChangeStatusTriggerProps = {};
    const html = renderToStaticMarkup(
      createElement(StaffChangeStatusTrigger, props),
    );

    expect(html).toContain('type="button"');
    expect(html).toContain("data-change-status");
    expect(html).toContain(">Change status<");
    expect(html).not.toContain('disabled=""');
  });

  it("renders disabled when the page supplies the disabled prop", () => {
    const html = renderToStaticMarkup(
      createElement(StaffChangeStatusTrigger, { disabled: true }),
    );

    expect(html).toContain('disabled=""');
    expect(html).toContain(">Change status<");
  });
});

describe("P-10 closed notice", () => {
  it("renders the live copy, the title tabIndex and the panel treatment", () => {
    const html = renderToStaticMarkup(createElement(StaffClosedNotice));

    expect(html).toContain("data-staff-closed-notice");
    expect(html).toContain('aria-labelledby="staff-closed-title"');
    expect(html).toContain('id="staff-closed-title"');
    expect(html).toContain('tabindex="-1"');
    expect(html).toContain("outline-none");
    expect(html).toContain("This ticket is closed");
    expect(html).toContain(
      "Customers and staff cannot reply until the ticket is reopened.",
    );
    expect(html).toContain(
      "Reopening returns it to the queue with its history intact.",
    );
    expect(html).not.toContain("Reopen the ticket to reply.");
    expect(html).not.toContain("Reopening arrives in a later release.");
    expect(html).toContain("border-t");
    expect(html).toContain("bg-card");
    expect(html).not.toContain("data-reply-composer");
  });
});
