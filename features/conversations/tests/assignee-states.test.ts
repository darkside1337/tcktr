import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import {
  QUEUE_PRIORITY,
  QUEUE_STATUS,
} from "../../tickets/components/queue-labels";
import { nextStatusesForStaff } from "../../tickets/domain/transitions";
import type { StaffTicketDetail } from "../../tickets/queries";
import { ASSIGNEE_UNASSIGNED, TICKET_PRIORITIES } from "../../tickets/schemas";
import {
  AssigneeControl,
  type AssigneeControlProps,
} from "../components/assignee-control";
import { PriorityControl } from "../components/priority-control";
import { StatusControl } from "../components/status-control";
import { TicketDetailsBody } from "../components/ticket-details-body";

// P-10's context rail and Ticket details sheet mount the same control twice, so
// every ARIA id assertion runs for both prefixes.
const PREFIXES = ["rail", "sheet"] as const;

const AMIR = {
  userId: "11111111-1111-4111-8111-111111111111",
  displayName: "Amir Admin",
};
const ADA = {
  userId: "22222222-2222-4222-8222-222222222222",
  displayName: "Ada Agent",
};
const SASHA = {
  userId: "33333333-3333-4333-8333-333333333333",
  displayName: "Sasha Suspended",
};
const CARA = {
  userId: "55555555-5555-4555-8555-555555555555",
  displayName: "Cara Customer",
};

// listAssignableStaff returns active staff by display name.
const ACTIVE_STAFF = [ADA, AMIR];

const REVIEW_HREF = "/o/acme/tickets/7?from=%2Fo%2Facme%2Ftickets";
const SIGN_IN_HREF = `/login?reason=session-expired&next=${encodeURIComponent(
  REVIEW_HREF,
)}`;

const AGENT_REASON =
  "Only owners and admins can reassign another teammate's ticket.";
const FAILURE = {
  title: "The assignee could not be changed",
  body: "Nothing was changed. Try again.",
};
const INELIGIBLE = {
  title: "That member is no longer eligible",
  body: "Nothing was changed. Choose another assignee.",
};
const CONFLICT = {
  title: "This ticket changed while you were working",
  body: "Review the latest before changing the assignee.",
  action: "review-latest",
} as const;
const EXPIRED = {
  title: "Your session has expired. Sign in again and try again.",
  body: "",
  action: "sign-in",
} as const;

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

const TICKET: StaffTicketDetail = {
  id: "66666666-6666-4666-8666-666666666666",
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

function render(overrides: Partial<AssigneeControlProps> = {}): string {
  const idPrefix = overrides.idPrefix ?? "rail";
  return renderToStaticMarkup(
    createElement(AssigneeControl, {
      idPrefix,
      value: ASSIGNEE_UNASSIGNED,
      currentAssignee: null,
      assignableStaff: ACTIVE_STAFF,
      currentUserId: AMIR.userId,
      role: "admin",
      reviewHref: REVIEW_HREF,
      signInHref: SIGN_IN_HREF,
      ...overrides,
    }),
  );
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

function selectedValue(html: string): string {
  const selected = options(html).find((option) =>
    /<option[^>]*selected[^>]*>/.test(option),
  );
  return selected ? (/value="([^"]*)"/.exec(selected)?.[1] ?? "") : "";
}

describe("P-10 assignee control options", () => {
  it("gives owners and admins Unassigned plus the active staff in list order", () => {
    for (const idPrefix of PREFIXES) {
      const html = render({ idPrefix, role: "owner" });
      const select = selectTag(html);

      expect(select).toContain('name="assigneeUserId"');
      expect(select).toContain(`aria-labelledby="${idPrefix}-assignee-label"`);
      expect(select).not.toContain("aria-describedby");
      expect(select).not.toContain('disabled=""');

      expect(optionValues(html)).toEqual([
        ASSIGNEE_UNASSIGNED,
        ADA.userId,
        AMIR.userId,
      ]);
      expect(html).toContain("Unassigned");
      expect(html).toContain(ADA.displayName);
      expect(html).toContain(AMIR.displayName);
      expect(html).not.toContain(SASHA.userId);
      expect(html).not.toContain(CARA.userId);
      expect(selectedValue(html)).toBe(ASSIGNEE_UNASSIGNED);
    }
  });

  it("gives an agent Unassigned and themselves only", () => {
    const unassigned = render({
      role: "agent",
      currentUserId: ADA.userId,
    });

    expect(optionValues(unassigned)).toEqual([ASSIGNEE_UNASSIGNED, ADA.userId]);
    expect(unassigned).not.toContain(AMIR.userId);
    expect(selectTag(unassigned)).not.toContain('disabled=""');
    expect(selectedValue(unassigned)).toBe(ASSIGNEE_UNASSIGNED);

    const own = render({
      role: "agent",
      currentUserId: ADA.userId,
      value: ADA.userId,
      currentAssignee: ADA,
    });

    expect(optionValues(own)).toEqual([ASSIGNEE_UNASSIGNED, ADA.userId]);
    expect(selectedValue(own)).toBe(ADA.userId);
    expect(selectTag(own)).not.toContain('disabled=""');
  });

  it("disables an agent on a teammate's ticket with the exact reason", () => {
    for (const idPrefix of PREFIXES) {
      const html = render({
        idPrefix,
        role: "agent",
        currentUserId: ADA.userId,
        value: AMIR.userId,
        currentAssignee: AMIR,
      });
      const select = selectTag(html);

      expect(select).toContain('disabled=""');
      expect(select).toContain(
        `aria-describedby="${idPrefix}-assignee-reason"`,
      );
      expect(html).toContain(`id="${idPrefix}-assignee-reason"`);
      expect(text(html)).toContain(AGENT_REASON);
      expect(optionValues(html)).toEqual([AMIR.userId]);
      expect(selectedValue(html)).toBe(AMIR.userId);
    }
  });

  it("renders a decorative dropdown chevron beside the select", () => {
    for (const idPrefix of PREFIXES) {
      const html = render({ idPrefix });
      const select = selectTag(html);

      expect(html).toMatch(/<svg[^>]*aria-hidden="true"/);
      expect(html).toContain("pointer-events-none");
      expect(html).toContain("right-3");
      expect(select).not.toContain("<svg");
    }
  });

  it("shows a current ineligible assignee only as a disabled selected option", () => {
    const html = render({
      value: SASHA.userId,
      currentAssignee: SASHA,
    });

    const ineligible = options(html).find((option) =>
      option.includes(`value="${SASHA.userId}"`),
    );
    expect(ineligible).toBeDefined();
    expect(ineligible).toContain('disabled=""');
    expect(selectedValue(html)).toBe(SASHA.userId);
    expect(selectTag(html)).not.toContain('disabled=""');
  });
});

describe("P-10 assignee control states", () => {
  it("disables the select on a staff-list failure without calling the assignee ineligible", () => {
    for (const idPrefix of PREFIXES) {
      const html = render({
        idPrefix,
        staffListFailed: true,
        value: AMIR.userId,
        currentAssignee: AMIR,
      });
      const select = selectTag(html);

      expect(select).toContain('disabled=""');
      expect(select).not.toContain("aria-describedby");
      expect(optionValues(html)).toEqual([AMIR.userId]);
      expect(options(html)[0]).not.toContain('disabled=""');
      expect(selectedValue(html)).toBe(AMIR.userId);
      expect(html).toContain("The staff list could not be loaded");
      expect(html).toContain("Nothing has changed. Try again.");
      expect(html).toContain(`href="${REVIEW_HREF}"`);
      expect(html).toContain(">Try again<");
      expect(html).not.toContain("no longer eligible");
    }
  });

  it("marks the select busy while a change is pending", () => {
    const html = render({ pending: true });

    expect(selectTag(html)).toContain('aria-busy="true"');
    expect(selectTag(html)).not.toContain('disabled=""');
  });

  it("renders the generic failure and ineligible notices verbatim", () => {
    for (const notice of [FAILURE, INELIGIBLE]) {
      const html = render({ error: notice });

      expect(html).toContain(notice.title);
      expect(html).toContain(notice.body);
      expect(selectTag(html)).not.toContain('disabled=""');
    }
  });

  it("offers the sign-in link after the session expires", () => {
    const html = render({ error: EXPIRED });

    expect(html).toContain(EXPIRED.title);
    expect(html).toContain("Sign in");
    expect(text(html)).toContain(`href="${SIGN_IN_HREF}"`);
    expect(selectTag(html)).not.toContain('disabled=""');
  });

  it("disables the select on a stale conflict and links a full reload", () => {
    const html = render({ error: CONFLICT });

    expect(html).toContain(CONFLICT.title);
    expect(html).toContain(CONFLICT.body);
    expect(selectTag(html)).toContain('disabled=""');
    expect(text(html)).toContain(`href="${REVIEW_HREF}"`);
    expect(html).toContain(">Review the latest<");
  });

  it("resets the controlled value to the accepted assignee after an error", () => {
    const html = render({
      value: ADA.userId,
      currentAssignee: ADA,
      error: FAILURE,
    });

    expect(selectedValue(html)).toBe(ADA.userId);
    const accepted = options(html).find((option) =>
      option.includes(`value="${ADA.userId}"`),
    );
    expect(accepted).toBeDefined();
    expect(accepted).not.toContain('disabled=""');
    expect(selectTag(html)).not.toContain('disabled=""');
  });

  it("keeps one persistent polite status and announces only a change", () => {
    const assigned = render({ announcement: "Assigned to Ada Agent" });

    expect(assigned.match(/role="status" aria-live="polite"/g)).toHaveLength(1);
    expect(assigned).toContain(">Assigned to Ada Agent<");

    const cleared = render({ announcement: "Ticket unassigned" });
    expect(cleared).toContain(">Ticket unassigned<");

    const noop = render();
    expect(noop).toMatch(
      /<p role="status" aria-live="polite" class="sr-only"><\/p>/,
    );
  });

  it("never renders the caption id; the fact owns it once and controls stay live", () => {
    for (const idPrefix of PREFIXES) {
      expect(render({ idPrefix })).not.toContain(
        `id="${idPrefix}-assignee-label"`,
      );

      const body = renderToStaticMarkup(
        createElement(TicketDetailsBody, {
          ticket: TICKET,
          idPrefix,
          assigneeControl: createElement(AssigneeControl, {
            idPrefix,
            value: ASSIGNEE_UNASSIGNED,
            currentAssignee: null,
            assignableStaff: ACTIVE_STAFF,
            currentUserId: AMIR.userId,
            role: "admin",
            reviewHref: REVIEW_HREF,
            signInHref: SIGN_IN_HREF,
          }),
          statusControl: createElement(StatusControl, {
            idPrefix,
            value: TICKET.status,
            options: [
              TICKET.status,
              ...nextStatusesForStaff(TICKET.status),
            ].map((value) => ({ value, label: QUEUE_STATUS[value].label })),
            reviewHref: REVIEW_HREF,
            signInHref: SIGN_IN_HREF,
          }),
          priorityControl: createElement(PriorityControl, {
            idPrefix,
            value: TICKET.priority,
            options: TICKET_PRIORITIES.map((value) => ({
              value,
              label: QUEUE_PRIORITY[value].label,
            })),
            reviewHref: REVIEW_HREF,
            signInHref: SIGN_IN_HREF,
          }),
        }),
      );

      const labelId = `id="${idPrefix}-assignee-label"`;
      expect(body.split(labelId)).toHaveLength(2);
      expect(body).toContain(`aria-labelledby="${idPrefix}-assignee-label"`);
      expect(body).not.toContain(`id="${idPrefix}-assignee-reason"`);

      const priority = new RegExp(
        `<select[^>]*aria-labelledby="${idPrefix}-priority-label"[^>]*>[\\s\\S]*?</select>`,
      ).exec(body)?.[0];
      const status = new RegExp(
        `<select[^>]*aria-labelledby="${idPrefix}-status-label"[^>]*>[\\s\\S]*?</select>`,
      ).exec(body)?.[0];
      expect(priority).not.toBe("");
      expect(priority).not.toContain('disabled=""');
      expect(priority).not.toContain("aria-describedby");
      expect(status).not.toBe("");
      expect(status).not.toContain('disabled=""');
      expect(status).not.toContain("aria-describedby");
      expect(body).not.toContain(
        "Changing the priority arrives in a later release.",
      );
      expect(body).not.toContain(
        "Changing the status arrives in a later release.",
      );
      expect(body).not.toContain(`id="${idPrefix}-priority-reason"`);
      expect(body).not.toContain(`id="${idPrefix}-status-reason"`);
    }
  });
});
