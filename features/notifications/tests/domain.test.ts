import { describe, expect, it } from "vitest";
import {
  MATRIX,
  NOTIFICATION_KINDS,
  notificationHref,
  notificationTitleKind,
  notificationTitleText,
  resolveRecipients,
  type NotificationTitleKey,
  type NotificationAudience,
} from "@/features/notifications/domain";

const ACTOR = "10000000-0000-4000-8000-000000000001";
const CUSTOMER = "10000000-0000-4000-8000-000000000002";
const ASSIGNEE = "10000000-0000-4000-8000-000000000003";
const STAFF_A = "10000000-0000-4000-8000-000000000004";
const STAFF_B = "10000000-0000-4000-8000-000000000005";
const INACTIVE = "10000000-0000-4000-8000-000000000006";

function audience(
  overrides: Partial<NotificationAudience> = {},
): NotificationAudience {
  return {
    customerUserId: CUSTOMER,
    assigneeUserId: ASSIGNEE,
    activeStaffUserIds: [ASSIGNEE, STAFF_A, STAFF_B],
    ...overrides,
  };
}

describe("resolveRecipients", () => {
  it("notifies only the new assignee for an assignment", () => {
    const recipients = resolveRecipients("ticket.assigned", audience(), ACTOR);

    expect(recipients).toEqual([ASSIGNEE]);
  });

  it("never notifies the actor of their own assignment", () => {
    expect(
      resolveRecipients(
        "ticket.assigned",
        audience({ assigneeUserId: ACTOR }),
        ACTOR,
      ),
    ).toEqual([]);
  });

  it("addresses the assignee for a customer reply on an assigned ticket", () => {
    expect(
      resolveRecipients("ticket.reply_public_customer", audience(), CUSTOMER),
    ).toEqual([ASSIGNEE]);
  });

  it("addresses every active staff member for a customer reply when unassigned", () => {
    expect(
      resolveRecipients(
        "ticket.reply_public_customer",
        audience({ assigneeUserId: null }),
        CUSTOMER,
      ),
    ).toEqual([ASSIGNEE, STAFF_A, STAFF_B]);
  });

  it("does not treat an inactive assignee as unassigned", () => {
    expect(
      resolveRecipients(
        "ticket.reply_public_customer",
        audience({ assigneeUserId: INACTIVE }),
        CUSTOMER,
      ),
    ).toEqual([]);
  });

  it("addresses the customer for a staff reply", () => {
    expect(
      resolveRecipients("ticket.reply_public_staff", audience(), STAFF_A),
    ).toEqual([CUSTOMER]);
  });

  it("addresses the customer and the assignee for a status change", () => {
    expect(
      resolveRecipients("ticket.status_changed", audience(), STAFF_A),
    ).toEqual([CUSTOMER, ASSIGNEE].sort());
  });

  it("excludes the actor from a status change", () => {
    expect(
      resolveRecipients(
        "ticket.status_changed",
        audience({ assigneeUserId: ACTOR }),
        ACTOR,
      ),
    ).toEqual([CUSTOMER]);
  });

  it("deduplicates a user who is both the customer and the assignee", () => {
    expect(
      resolveRecipients(
        "ticket.status_changed",
        audience({ customerUserId: ASSIGNEE }),
        ACTOR,
      ),
    ).toEqual([ASSIGNEE]);
  });

  it("skips inactive recipients represented as null or absent", () => {
    expect(
      resolveRecipients(
        "ticket.status_changed",
        audience({ customerUserId: null, assigneeUserId: null }),
        ACTOR,
      ),
    ).toEqual([]);
    expect(
      resolveRecipients(
        "ticket.reply_public_customer",
        audience({ assigneeUserId: null, activeStaffUserIds: [] }),
        CUSTOMER,
      ),
    ).toEqual([]);
  });
});

describe("notification title kind", () => {
  it("classifies every known type as itself", () => {
    expect(notificationTitleKind("ticket.reply_public_staff")).toBe(
      "ticket.reply_public_staff",
    );
    expect(notificationTitleKind("ticket.reply_public_customer")).toBe(
      "ticket.reply_public_customer",
    );
    expect(notificationTitleKind("ticket.assigned")).toBe("ticket.assigned");
    expect(notificationTitleKind("ticket.status_changed")).toBe(
      "ticket.status_changed",
    );
  });

  it("falls back to the generic kind for an unknown historical type", () => {
    // The stored type is never rendered and never translated by string
    // comparison: an unrecognised value only selects the generic title.
    expect(notificationTitleKind("ticket.priority_changed")).toBe("generic");
    expect(notificationTitleKind("future.type")).toBe("generic");
    expect(notificationTitleKind("")).toBe("generic");
  });
});

describe("notification title text", () => {
  // Structure only: the real catalog copy is covered by the parity test and
  // the rendered views, so this test can focus on key choice and bidi.
  const translate = (key: NotificationTitleKey, values?: { ticket: string }) =>
    values ? `${key}:${values.ticket}` : key;

  it("keeps the ticket key plain in English", () => {
    expect(
      notificationTitleText(
        translate,
        { type: "ticket.assigned", ticketNumber: 7 },
        false,
      ),
    ).toBe("item.title.assigned.ticket:TCK-7");
  });

  it("LTR-isolates the ticket key when the copy runs RTL", () => {
    expect(
      notificationTitleText(
        translate,
        { type: "ticket.assigned", ticketNumber: 7 },
        true,
      ),
    ).toBe("item.title.assigned.ticket:\u2066TCK-7\u2069");
  });

  it("shares the reply title between the two reply types", () => {
    for (const type of [
      "ticket.reply_public_customer",
      "ticket.reply_public_staff",
    ]) {
      expect(
        notificationTitleText(translate, { type, ticketNumber: 3 }, false),
      ).toBe("item.title.reply.ticket:TCK-3");
    }
  });

  it("uses the generic no-ticket title for an unknown type", () => {
    expect(
      notificationTitleText(
        translate,
        { type: "future.type", ticketNumber: null },
        false,
      ),
    ).toBe("item.title.generic.noTicket");
  });
});

describe("notification href", () => {
  it("points at the shared ticket route and the queue without a ticket", () => {
    expect(notificationHref("northwind", 42)).toBe("/o/northwind/tickets/42");
    expect(notificationHref("northwind", null)).toBe("/o/northwind/tickets");
  });
});

describe("MATRIX", () => {
  it("covers the closed kind vocabulary exactly", () => {
    expect(Object.keys(MATRIX).sort()).toEqual([...NOTIFICATION_KINDS].sort());
    // Priority changes and internal notes have no kind at all, so they can
    // never resolve a recipient.
    expect(NOTIFICATION_KINDS as readonly string[]).not.toContain(
      "ticket.priority_changed",
    );
    expect(NOTIFICATION_KINDS as readonly string[]).not.toContain(
      "ticket.internal_note",
    );
  });
});
