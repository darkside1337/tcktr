import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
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
} from "@/features/tickets/schemas";
import {
  AssigneeControl,
  type AssigneeControlProps,
} from "@/features/conversations/components/assignee-control";
import { PriorityControl } from "@/features/conversations/components/priority-control";
import { StatusControl } from "@/features/conversations/components/status-control";
import { TicketDetailsBody } from "@/features/conversations/components/ticket-details-body";
import { createTestTranslator } from "@/tests/support/i18n";

// P-10's context rail and Ticket details sheet mount the same control twice, so
// every ARIA id assertion runs for both prefixes.
const PREFIXES = ["rail", "sheet"] as const;
const en = createTestTranslator("en-GB");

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
  requester: {
    displayName: "Cara Customer",
    isDeleted: false,
    requestCount: 1,
  },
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

// The assignee tiles each render one radio input named assigneeUserId. These
// helpers read the tile values, labels, the checked tile and disabled tiles
// from the markup, in render order.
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
  const checked = radioInputs(html).find((input) => /\bchecked=""/.test(input));
  return checked ? (/value="([^"]*)"/.exec(checked)?.[1] ?? "") : "";
}

function enabledTile(input: string): boolean {
  return !/\bdisabled=""/.test(input);
}

function radiogroupTag(html: string): string {
  return /<div[^>]*role="radiogroup"[^>]*>/.exec(html)?.[0] ?? "";
}

function statusTileOptions(status: StaffTicketDetail["status"]) {
  const allowed = new Set([status, ...nextStatusesForStaff(status)]);
  return TICKET_STATUSES.map((value) => ({
    value,
    label: en(QUEUE_STATUS_KEYS[value]),
    disabled: !allowed.has(value),
  }));
}

describe("P-10 assignee control options", () => {
  it("gives owners and admins Unassigned plus the active staff as tiles in list order", () => {
    for (const idPrefix of PREFIXES) {
      const html = render({ idPrefix, role: "owner" });
      const group = radiogroupTag(html);

      expect(html).toContain("data-assignee-control");
      expect(group).toContain('role="radiogroup"');
      expect(group).toContain(`aria-labelledby="${idPrefix}-assignee-label"`);
      expect(group).not.toContain("aria-describedby");
      expect(group).toContain("grid-cols-2");
      expect(radioInputs(html)[0]).toContain('name="assigneeUserId"');

      expect(tileValues(html)).toEqual([
        ASSIGNEE_UNASSIGNED,
        ADA.userId,
        AMIR.userId,
      ]);
      expect(tileLabels(html)).toEqual([
        "Unassigned",
        ADA.displayName,
        AMIR.displayName,
      ]);
      expect(html).not.toContain(SASHA.userId);
      expect(html).not.toContain(CARA.userId);
      expect(checkedValue(html)).toBe(ASSIGNEE_UNASSIGNED);
      for (const input of radioInputs(html)) {
        expect(enabledTile(input)).toBe(true);
      }
    }
  });

  it("gives an agent Unassigned and themselves only", () => {
    const unassigned = render({
      role: "agent",
      currentUserId: ADA.userId,
    });

    expect(tileValues(unassigned)).toEqual([ASSIGNEE_UNASSIGNED, ADA.userId]);
    expect(unassigned).not.toContain(AMIR.userId);
    expect(checkedValue(unassigned)).toBe(ASSIGNEE_UNASSIGNED);
    for (const input of radioInputs(unassigned)) {
      expect(enabledTile(input)).toBe(true);
    }

    const own = render({
      role: "agent",
      currentUserId: ADA.userId,
      value: ADA.userId,
      currentAssignee: ADA,
    });

    expect(tileValues(own)).toEqual([ASSIGNEE_UNASSIGNED, ADA.userId]);
    expect(checkedValue(own)).toBe(ADA.userId);
    for (const input of radioInputs(own)) {
      expect(enabledTile(input)).toBe(true);
    }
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
      const group = radiogroupTag(html);

      expect(group).toContain('aria-describedby="');
      expect(group).toContain(`aria-describedby="${idPrefix}-assignee-reason"`);
      expect(html).toContain(`id="${idPrefix}-assignee-reason"`);
      expect(text(html)).toContain(AGENT_REASON);
      expect(tileValues(html)).toEqual([AMIR.userId]);
      expect(checkedValue(html)).toBe(AMIR.userId);
      expect(enabledTile(radioInputs(html)[0] ?? "")).toBe(false);
    }
  });

  it("renders no decorative dropdown chevron beside the tiles", () => {
    for (const idPrefix of PREFIXES) {
      const html = render({ idPrefix });

      expect(html).not.toContain("pointer-events-none");
      // Direction-safe: no decorative caret at the physical or logical end.
      expect(html).not.toMatch(/\b(?:right|end)-3\b/);
      expect(html).not.toContain("<select");
      expect(html).not.toContain("<option");
    }
  });

  it("shows a current ineligible assignee only as a disabled checked tile", () => {
    const html = render({
      value: SASHA.userId,
      currentAssignee: SASHA,
    });

    expect(tileValues(html)).toEqual([
      ASSIGNEE_UNASSIGNED,
      ADA.userId,
      AMIR.userId,
      SASHA.userId,
    ]);
    const ineligible = radioInputs(html).find((input) =>
      input.includes(`value="${SASHA.userId}"`),
    );
    expect(ineligible).toBeDefined();
    expect(ineligible).toContain('disabled=""');
    expect(checkedValue(html)).toBe(SASHA.userId);
    for (const input of radioInputs(html)) {
      if (!input.includes(SASHA.userId)) {
        expect(enabledTile(input)).toBe(true);
      }
    }
  });
});

describe("P-10 assignee control states", () => {
  it("disables the tiles on a staff-list failure without calling the assignee ineligible", () => {
    for (const idPrefix of PREFIXES) {
      const html = render({
        idPrefix,
        staffListFailed: true,
        value: AMIR.userId,
        currentAssignee: AMIR,
      });
      const group = radiogroupTag(html);

      expect(group).not.toContain("aria-describedby");
      expect(tileValues(html)).toEqual([AMIR.userId]);
      expect(enabledTile(radioInputs(html)[0] ?? "")).toBe(false);
      expect(checkedValue(html)).toBe(AMIR.userId);
      expect(html).toContain("The staff list could not be loaded");
      expect(html).toContain("Nothing has changed. Try again.");
      expect(html).toContain(`href="${REVIEW_HREF}"`);
      expect(html).toContain(">Try again<");
      expect(html).not.toContain("no longer eligible");
    }
  });

  it("marks the radiogroup busy while a change is pending without disabling tiles", () => {
    const html = render({ pending: true });

    expect(radiogroupTag(html)).toContain('aria-busy="true"');
    for (const input of radioInputs(html)) {
      expect(enabledTile(input)).toBe(true);
    }
  });

  it("renders the generic failure and ineligible notices verbatim", () => {
    for (const notice of [FAILURE, INELIGIBLE]) {
      const html = render({ error: notice });

      expect(html).toContain(notice.title);
      expect(html).toContain(notice.body);
      for (const input of radioInputs(html)) {
        expect(enabledTile(input)).toBe(true);
      }
    }
  });

  it("offers the sign-in link after the session expires", () => {
    const html = render({ error: EXPIRED });

    expect(html).toContain(EXPIRED.title);
    expect(html).toContain("Sign in");
    expect(text(html)).toContain(`href="${SIGN_IN_HREF}"`);
    for (const input of radioInputs(html)) {
      expect(enabledTile(input)).toBe(true);
    }
  });

  it("disables every tile on a stale conflict and links a full reload", () => {
    const html = render({ error: CONFLICT });

    expect(html).toContain(CONFLICT.title);
    expect(html).toContain(CONFLICT.body);
    for (const input of radioInputs(html)) {
      expect(enabledTile(input)).toBe(false);
    }
    expect(text(html)).toContain(`href="${REVIEW_HREF}"`);
    expect(html).toContain(">Review the latest<");
  });

  it("resets the checked tile to the accepted assignee after an error", () => {
    const html = render({
      value: ADA.userId,
      currentAssignee: ADA,
      error: FAILURE,
    });

    expect(checkedValue(html)).toBe(ADA.userId);
    const accepted = radioInputs(html).find((input) =>
      input.includes(`value="${ADA.userId}"`),
    );
    expect(accepted).toBeDefined();
    expect(enabledTile(accepted ?? "")).toBe(true);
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
            options: statusTileOptions(TICKET.status),
            reviewHref: REVIEW_HREF,
            signInHref: SIGN_IN_HREF,
          }),
          priorityControl: createElement(PriorityControl, {
            idPrefix,
            value: TICKET.priority,
            options: TICKET_PRIORITIES.map((value) => ({
              value,
              label: en(QUEUE_PRIORITY_KEYS[value]),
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

      const priorityGroup = new RegExp(
        `<div[^>]*role="radiogroup"[^>]*aria-labelledby="${idPrefix}-priority-label"[^>]*>[\\s\\S]*?</div>`,
      ).exec(body)?.[0];
      const statusGroup = new RegExp(
        `<div[^>]*role="radiogroup"[^>]*aria-labelledby="${idPrefix}-status-label"[^>]*>[\\s\\S]*?</div>`,
      ).exec(body)?.[0];
      expect(priorityGroup).toBeDefined();
      expect(priorityGroup).not.toContain('disabled=""');
      expect(priorityGroup).not.toContain("aria-describedby");
      expect(statusGroup).toBeDefined();
      // The waiting-for-customer ticket can still move to its staff-legal
      // next statuses; only the illegal tiles are disabled.
      const statusDisabled = [
        ...(statusGroup ?? "").matchAll(/<input[^>]*type="radio"[^>]*>/g),
      ]
        .map((match) => match[0])
        .filter((input) => /\bdisabled=""/.test(input))
        .map((input) => /value="([^"]*)"/.exec(input)?.[1] ?? "");
      expect(statusDisabled).toEqual(["in_progress", "closed"]);
      expect(statusGroup).not.toContain("aria-describedby");
      expect(body).not.toContain(
        "Changing the priority arrives in a later release.",
      );
      expect(body).not.toContain(
        "Changing the status arrives in a later release.",
      );
      expect(body).not.toContain(`id="${idPrefix}-priority-reason"`);
      expect(body).not.toContain(`id="${idPrefix}-status-reason"`);
      expect(body).toContain(">1 request<");
    }
  });
});
