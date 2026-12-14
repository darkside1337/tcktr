import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import {
  QUEUE_PRIORITY,
  QUEUE_STATUS,
} from "../../tickets/components/queue-labels";
import { nextStatusesForStaff } from "../../tickets/domain/transitions";
import type { StaffTicketDetail } from "../../tickets/queries";
import {
  ASSIGNEE_UNASSIGNED,
  TICKET_PRIORITIES,
  TICKET_STATUSES,
  type TicketPriority,
  type TicketStatus,
} from "../../tickets/schemas";
import { AssigneeControl } from "../components/assignee-control";
import { PriorityControl } from "../components/priority-control";
import { StaffClosedNotice } from "../components/staff-closed-notice";
import { StatusControl } from "../components/status-control";
import { TicketDetailsBody } from "../components/ticket-details-body";

const PREFIXES = ["rail", "sheet"] as const;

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

function text(html: string): string {
  return html
    .replaceAll("&#x27;", "'")
    .replaceAll("&quot;", '"')
    .replaceAll("&lt;", "<")
    .replaceAll("&gt;", ">")
    .replaceAll("&amp;", "&");
}

function selectTag(html: string): string {
  return /<select[^>]*>/.exec(html)?.[0] ?? "";
}

function options(html: string): string[] {
  return [...html.matchAll(/<option[^>]*>[\s\S]*?<\/option>/g)].map(
    (match) => match[0],
  );
}

function optionValues(html: string): string[] {
  return options(html).map(
    (option) => /value="([^"]*)"/.exec(option)?.[1] ?? "",
  );
}

function optionLabels(html: string): string[] {
  return options(html).map((option) =>
    text(/<option[^>]*>([\s\S]*?)<\/option>/.exec(option)?.[1] ?? ""),
  );
}

function selectedValue(html: string): string {
  const selected = options(html).find((option) =>
    /<option[^>]*selected[^>]*>/.test(option),
  );
  return selected ? (/value="([^"]*)"/.exec(selected)?.[1] ?? "") : "";
}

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

function renderStatus(
  overrides: Partial<Parameters<typeof StatusControl>[0]> = {},
): string {
  const idPrefix = overrides.idPrefix ?? "rail";
  const value = overrides.value ?? "waiting_for_customer";
  return renderToStaticMarkup(
    createElement(StatusControl, {
      idPrefix,
      value,
      options: statusOptions(value),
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
  requester: { displayName: "Cara Customer", isDeleted: false },
  assignee: null,
};

const CLOSED_TICKET: StaffTicketDetail = { ...BASE_TICKET, status: "closed" };

function renderBody(idPrefix: string, ticket: StaffTicketDetail): string {
  return renderToStaticMarkup(
    createElement(TicketDetailsBody, {
      ticket,
      idPrefix,
      assigneeControl: createElement(AssigneeControl, {
        idPrefix,
        value: ASSIGNEE_UNASSIGNED,
        currentAssignee: null,
        assignableStaff: [],
        currentUserId: "44444444-4444-4444-8444-444444444444",
        role: "admin",
        reviewHref: REVIEW_HREF,
        signInHref: SIGN_IN_HREF,
      }),
      statusControl: createElement(StatusControl, {
        idPrefix,
        value: ticket.status,
        options: statusOptions(ticket.status),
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

describe("P-10 status control", () => {
  it("offers the current status plus staff-allowed next statuses in table order", () => {
    for (const idPrefix of PREFIXES) {
      for (const status of TICKET_STATUSES) {
        const html = renderStatus({
          idPrefix,
          value: status,
          options: statusOptions(status),
        });
        const select = selectTag(html);
        const expected = [status, ...nextStatusesForStaff(status)];

        expect(html).toContain("data-status-control");
        expect(select).toContain('name="status"');
        expect(select).toContain(`aria-labelledby="${idPrefix}-status-label"`);
        expect(select).not.toContain("aria-describedby");
        expect(select).not.toContain('disabled=""');
        expect(optionValues(html)).toEqual(expected);
        expect(optionLabels(html)).toEqual(
          expected.map((value) => QUEUE_STATUS[value].label),
        );
        expect(selectedValue(html)).toBe(status);
      }

      const closed = renderStatus({
        idPrefix,
        value: "closed",
        options: statusOptions("closed"),
      });
      expect(optionValues(closed)).toEqual(["closed", "open"]);
    }
  });

  it("renders notices from the action state and holds on conflict", () => {
    const conflict = renderStatus({ error: CONFLICT, value: "in_progress" });

    expect(conflict).toContain(CONFLICT.title);
    expect(conflict).toContain(CONFLICT.body);
    expect(selectTag(conflict)).toContain('disabled=""');
    expect(selectedValue(conflict)).toBe("in_progress");
    expect(text(conflict)).toContain(`href="${REVIEW_HREF}"`);
    expect(conflict).toContain(">Review the latest<");

    const failed = renderStatus({ error: FAILURE, value: "resolved" });

    expect(failed).toContain(FAILURE.title);
    expect(failed).toContain(FAILURE.body);
    expect(selectTag(failed)).not.toContain('disabled=""');
    expect(selectedValue(failed)).toBe("resolved");
    expect(failed).not.toContain("Review the latest");
    expect(failed).not.toContain("Sign in");

    const expired = renderStatus({ error: EXPIRED });

    expect(expired).toContain(EXPIRED.title);
    expect(selectTag(expired)).not.toContain('disabled=""');
    expect(text(expired)).toContain(`href="${SIGN_IN_HREF}"`);
    expect(expired).toContain(">Sign in<");
    expect(expired).not.toContain("Review the latest");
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
  it("offers all four priorities in the pinned order", () => {
    expect(Object.keys(QUEUE_PRIORITY)).toEqual([...TICKET_PRIORITIES]);

    for (const idPrefix of PREFIXES) {
      const html = renderPriority({ idPrefix });
      const select = selectTag(html);

      expect(html).toContain("data-priority-control");
      expect(select).toContain('name="priority"');
      expect(select).toContain(`aria-labelledby="${idPrefix}-priority-label"`);
      expect(select).not.toContain("aria-describedby");
      expect(select).not.toContain('disabled=""');
      expect(optionValues(html)).toEqual(["low", "normal", "high", "urgent"]);
      expect(optionLabels(html)).toEqual(["Low", "Normal", "High", "Urgent"]);
      expect(selectedValue(html)).toBe("high");
    }
  });

  it("disables priority on closed with the reason id and omits it elsewhere", () => {
    for (const idPrefix of PREFIXES) {
      const closed = renderPriority({
        idPrefix,
        closedReason: PRIORITY_CLOSED_REASON,
      });
      const select = selectTag(closed);

      expect(select).toContain('disabled=""');
      expect(select).toContain(
        `aria-describedby="${idPrefix}-priority-reason"`,
      );
      expect(closed).toContain(`id="${idPrefix}-priority-reason"`);
      expect(text(closed)).toContain(PRIORITY_CLOSED_REASON);

      const open = renderPriority({ idPrefix });

      expect(selectTag(open)).not.toContain('disabled=""');
      expect(open).not.toContain(`id="${idPrefix}-priority-reason"`);
      expect(open).not.toContain(PRIORITY_CLOSED_REASON);
    }
  });

  it("renders notices, holds conflict, resets value for retry and signs in", () => {
    const conflict = renderPriority({ error: CONFLICT, value: "urgent" });

    expect(conflict).toContain(CONFLICT.title);
    expect(conflict).toContain(CONFLICT.body);
    expect(selectTag(conflict)).toContain('disabled=""');
    expect(selectedValue(conflict)).toBe("urgent");
    expect(text(conflict)).toContain(`href="${REVIEW_HREF}"`);
    expect(conflict).toContain(">Review the latest<");

    const failed = renderPriority({
      error: PRIORITY_FAILURE,
      value: "normal",
    });

    expect(failed).toContain(PRIORITY_FAILURE.title);
    expect(failed).toContain(PRIORITY_FAILURE.body);
    expect(selectTag(failed)).not.toContain('disabled=""');
    expect(selectedValue(failed)).toBe("normal");

    const expired = renderPriority({ error: EXPIRED, value: "urgent" });

    expect(expired).toContain(EXPIRED.title);
    expect(text(expired)).toContain(`href="${SIGN_IN_HREF}"`);
    expect(expired).toContain(">Sign in<");
    expect(selectTag(expired)).not.toContain('disabled=""');
    expect(selectedValue(expired)).toBe("urgent");
  });

  it("keeps one persistent polite status and stays quiet on a no-op", () => {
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

describe("P-10 ticket details slots and captions", () => {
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
    }
  });

  it("renders exactly one priority reason id on closed and keeps status live", () => {
    for (const idPrefix of PREFIXES) {
      const body = renderBody(idPrefix, CLOSED_TICKET);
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

      const priority = new RegExp(
        `<select[^>]*aria-labelledby="${idPrefix}-priority-label"[^>]*>[\\s\\S]*?</select>`,
      ).exec(body)?.[0];
      const status = new RegExp(
        `<select[^>]*aria-labelledby="${idPrefix}-status-label"[^>]*>[\\s\\S]*?</select>`,
      ).exec(body)?.[0];
      expect(priority).toContain('disabled=""');
      expect(priority).toContain(
        `aria-describedby="${idPrefix}-priority-reason"`,
      );
      expect(status).not.toContain('disabled=""');
      expect(status).not.toContain("aria-describedby");
      expect(status).toMatch(/<option[^>]*selected[^>]*>Closed<\/option>/);
      expect(status).toContain('<option value="open">Open</option>');
    }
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
    expect(html).toContain("Reopen the ticket to reply.");
    expect(html).not.toContain("Reopening arrives in a later release.");
    expect(html).toContain("border-t");
    expect(html).toContain("bg-card");
    expect(html).not.toContain("data-reply-composer");
  });
});
