import { describe, expect, it } from "vitest";
import {
  MATRIX,
  NOTIFICATION_KINDS,
  notificationHref,
  notificationTitle,
  resolveRecipients,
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

describe("notification copy", () => {
  it("derives a title from the type and ticket number", () => {
    expect(notificationTitle("ticket.reply_public_staff", 1048)).toBe(
      "New reply on TCK-1048",
    );
  });

  it("covers every known type and falls back for an unknown one", () => {
    expect(notificationTitle("ticket.reply_public_customer", 3)).toBe(
      "New reply on TCK-3",
    );
    expect(notificationTitle("ticket.assigned", 7)).toBe(
      "You were assigned TCK-7",
    );
    expect(notificationTitle("ticket.status_changed", 9)).toBe(
      "Status changed on TCK-9",
    );
    expect(notificationTitle("ticket.priority_changed", 9)).toBe(
      "Update on TCK-9",
    );
    expect(notificationTitle("future.type", null)).toBe("You have a new alert");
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
