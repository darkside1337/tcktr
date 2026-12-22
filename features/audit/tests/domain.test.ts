import { describe, expect, it } from "vitest";
import {
  auditEventActionKey,
  auditEventEmptyKey,
  auditLogTargetKind,
  CUSTOMER_VISIBLE_TICKET_EVENTS,
  describeAuditLogAction,
  describeAuditLogEmptyReason,
  describeAuditLogTarget,
  describeTicketEvent as describeTicketEventWithTranslator,
  isCustomerVisibleTicketEvent,
  mergeThreadTimeline,
  resolveAuditLogTarget,
  ticketEventActorLabel,
  type TicketHistoryEvent,
} from "@/features/audit/domain";
import type { AuditLogFilters } from "@/features/audit/schemas";
import { createTestTranslator } from "@/tests/support/i18n";

const t = createTestTranslator("en-GB");

function describeTicketEvent(
  event: TicketHistoryEvent,
  viewer: "staff" | "customer",
): string {
  return describeTicketEventWithTranslator(event, viewer, t);
}

function event(
  overrides: Partial<TicketHistoryEvent> = {},
): TicketHistoryEvent {
  return {
    id: "event-1",
    eventType: "ticket.created",
    actor: { kind: "user", name: "Ada Lovelace" },
    fromStatus: null,
    toStatus: null,
    fromPriority: null,
    toPriority: null,
    assigneeNames: { from: null, to: null },
    createdAt: "2026-12-05T10:00:00.000Z",
    ...overrides,
  };
}

const DEFAULTS: AuditLogFilters = {
  type: undefined,
  actor: undefined,
  range: "all",
  page: 1,
};

describe("isCustomerVisibleTicketEvent", () => {
  it("admits exactly the two-event allowlist", () => {
    expect(CUSTOMER_VISIBLE_TICKET_EVENTS).toEqual([
      "ticket.created",
      "ticket.status_changed",
    ]);
    expect(isCustomerVisibleTicketEvent("ticket.created")).toBe(true);
    expect(isCustomerVisibleTicketEvent("ticket.status_changed")).toBe(true);
  });

  it.each([
    "ticket.assigned",
    "ticket.unassigned",
    "ticket.priority_changed",
    "membership.removed",
    "",
  ])("refuses %s", (eventType) => {
    expect(isCustomerVisibleTicketEvent(eventType)).toBe(false);
  });
});

describe("mergeThreadTimeline", () => {
  const message = (id: string, createdAt: string) => ({
    id,
    createdAt,
    body: `body-${id}`,
  });

  it("interleaves messages and events by timestamp", () => {
    const merged = mergeThreadTimeline(
      [
        message("m1", "2026-12-05T10:00:01.000Z"),
        message("m2", "2026-12-05T10:00:03.000Z"),
      ],
      [
        event({ id: "e1", createdAt: "2026-12-05T10:00:02.000Z" }),
        event({ id: "e2", createdAt: "2026-12-05T10:00:04.000Z" }),
      ],
    );

    expect(merged.map((entry) => [entry.kind, entry.id])).toEqual([
      ["message", "m1"],
      ["event", "e1"],
      ["message", "m2"],
      ["event", "e2"],
    ]);
    expect(merged[0]).toEqual({
      kind: "message",
      id: "m1",
      createdAt: "2026-12-05T10:00:01.000Z",
      message: message("m1", "2026-12-05T10:00:01.000Z"),
    });
    expect(merged[1]).toEqual({
      kind: "event",
      id: "e1",
      createdAt: "2026-12-05T10:00:02.000Z",
      event: event({ id: "e1", createdAt: "2026-12-05T10:00:02.000Z" }),
    });
  });

  it("returns nothing for an empty thread", () => {
    expect(mergeThreadTimeline([], [])).toEqual([]);
    expect(mergeThreadTimeline([], [event()])).toHaveLength(1);
    expect(
      mergeThreadTimeline([message("m", "2026-12-05T10:00:00Z")], []),
    ).toHaveLength(1);
  });

  it("compares epoch milliseconds, not the ISO string", () => {
    const merged = mergeThreadTimeline(
      [message("later", "2026-12-05T10:00:01.500Z")],
      [event({ id: "earlier", createdAt: "2026-12-05T10:00:01.000Z" })],
    );
    expect(merged.map((entry) => entry.id)).toEqual(["earlier", "later"]);
  });

  it("puts a message before an event on an epoch tie, regardless of id", () => {
    const merged = mergeThreadTimeline(
      [message("z-message", "2026-12-05T10:00:01.000Z")],
      [event({ id: "a-event", createdAt: "2026-12-05T10:00:01.000Z" })],
    );
    expect(merged.map((entry) => entry.kind)).toEqual(["message", "event"]);
  });

  it("treats equal instants written in different offsets as a tie", () => {
    const merged = mergeThreadTimeline(
      [message("m", "2026-12-05T11:00:01+01:00")],
      [event({ id: "e", createdAt: "2026-12-05T10:00:01.000Z" })],
    );
    expect(merged.map((entry) => entry.kind)).toEqual(["message", "event"]);
  });

  it("orders equal-timestamp messages and events by id ascending", () => {
    const merged = mergeThreadTimeline(
      [
        message("m-b", "2026-12-05T10:00:01.000Z"),
        message("m-a", "2026-12-05T10:00:01.000Z"),
      ],
      [
        event({ id: "e-b", createdAt: "2026-12-05T10:00:01.000Z" }),
        event({ id: "e-a", createdAt: "2026-12-05T10:00:01.000Z" }),
      ],
    );
    expect(merged.map((entry) => entry.id)).toEqual([
      "m-a",
      "m-b",
      "e-a",
      "e-b",
    ]);
  });

  it("keeps the ticket.created event after its initial message on a tie", () => {
    const merged = mergeThreadTimeline(
      [message("initial-message", "2026-12-05T10:00:00.000Z")],
      [
        event({
          id: "created-event",
          eventType: "ticket.created",
          createdAt: "2026-12-05T10:00:00.000Z",
        }),
      ],
    );
    expect(merged.map((entry) => entry.kind)).toEqual(["message", "event"]);
  });

  it("keeps a reply before a status-change event on a tie", () => {
    const merged = mergeThreadTimeline(
      [message("reply", "2026-12-05T10:00:00.000Z")],
      [
        event({
          id: "status-event",
          eventType: "ticket.status_changed",
          fromStatus: "waiting_for_customer",
          toStatus: "open",
          createdAt: "2026-12-05T10:00:00.000Z",
        }),
      ],
    );
    expect(merged.map((entry) => entry.kind)).toEqual(["message", "event"]);
  });
});

describe("describeTicketEvent", () => {
  it("uses the staff and customer words for creation", () => {
    expect(describeTicketEvent(event(), "staff")).toBe("created the ticket");
    expect(describeTicketEvent(event(), "customer")).toBe(
      "created the request",
    );
  });

  it("renders status changes with the staff vocabulary", () => {
    expect(
      describeTicketEvent(
        event({
          eventType: "ticket.status_changed",
          fromStatus: "open",
          toStatus: "resolved",
        }),
        "staff",
      ),
    ).toBe("changed the status from Open to Resolved");
    expect(
      describeTicketEvent(
        event({
          eventType: "ticket.status_changed",
          fromStatus: "waiting_for_customer",
          toStatus: "in_progress",
        }),
        "staff",
      ),
    ).toBe("changed the status from Waiting for customer to In progress");
  });

  it("renders status changes with the customer vocabulary", () => {
    expect(
      describeTicketEvent(
        event({
          eventType: "ticket.status_changed",
          fromStatus: "open",
          toStatus: "waiting_for_customer",
        }),
        "customer",
      ),
    ).toBe("changed the status from Open to Waiting for you");
  });

  it("falls back to the destination and then the bare status phrase", () => {
    expect(
      describeTicketEvent(
        event({
          eventType: "ticket.status_changed",
          fromStatus: null,
          toStatus: "resolved",
        }),
        "staff",
      ),
    ).toBe("changed the status to Resolved");
    expect(
      describeTicketEvent(
        event({
          eventType: "ticket.status_changed",
          fromStatus: "open",
          toStatus: "not-a-status",
        }),
        "staff",
      ),
    ).toBe("changed the status");
    expect(
      describeTicketEvent(
        event({
          eventType: "ticket.status_changed",
          fromStatus: "not-a-status",
          toStatus: null,
        }),
        "customer",
      ),
    ).toBe("changed the status");
  });

  it("renders priority changes and falls back on malformed values", () => {
    expect(
      describeTicketEvent(
        event({
          eventType: "ticket.priority_changed",
          fromPriority: "normal",
          toPriority: "urgent",
        }),
        "staff",
      ),
    ).toBe("changed the priority from Normal to Urgent");
    expect(
      describeTicketEvent(
        event({
          eventType: "ticket.priority_changed",
          fromPriority: "normal",
          toPriority: "critical",
        }),
        "staff",
      ),
    ).toBe("changed the priority");
  });

  it("names assignees only when the narrow shape carries a name", () => {
    expect(
      describeTicketEvent(
        event({
          eventType: "ticket.assigned",
          assigneeNames: {
            from: null,
            to: { kind: "user", name: "Grace Hopper" },
          },
        }),
        "staff",
      ),
    ).toBe("assigned the ticket to Grace Hopper");
    expect(
      describeTicketEvent(event({ eventType: "ticket.assigned" }), "staff"),
    ).toBe("assigned the ticket");
    expect(
      describeTicketEvent(
        event({
          eventType: "ticket.unassigned",
          assigneeNames: {
            from: { kind: "user", name: "Grace Hopper" },
            to: null,
          },
        }),
        "staff",
      ),
    ).toBe("unassigned the ticket from Grace Hopper");
    expect(
      describeTicketEvent(event({ eventType: "ticket.unassigned" }), "staff"),
    ).toBe("unassigned the ticket");
  });

  it("never leaks assignee names or non-allowlisted actions to a customer", () => {
    for (const eventType of [
      "ticket.assigned",
      "ticket.unassigned",
      "ticket.priority_changed",
      "ticket.reopened",
    ]) {
      const phrase = describeTicketEvent(
        event({
          eventType,
          assigneeNames: {
            from: { kind: "user", name: "Grace Hopper" },
            to: { kind: "user", name: "Alan Turing" },
          },
        }),
        "customer",
      );
      expect(phrase).toBe("updated the ticket");
      expect(phrase).not.toContain("Grace");
      expect(phrase).not.toContain("Alan");
    }
  });

  it("falls back for an unknown staff event", () => {
    expect(
      describeTicketEvent(event({ eventType: "ticket.reopened" }), "staff"),
    ).toBe("updated the ticket");
  });

  it("never returns undefined for malformed values", () => {
    const statuses = [null, "", "open", "bogus"];
    for (const fromStatus of statuses) {
      for (const toStatus of statuses) {
        for (const viewer of ["staff", "customer"] as const) {
          const phrase = describeTicketEvent(
            event({
              eventType: "ticket.status_changed",
              fromStatus,
              toStatus,
            }),
            viewer,
          );
          expect(phrase).not.toContain("undefined");
          expect(phrase.length).toBeGreaterThan(0);
        }
      }
    }
  });
});

describe("ticketEventActorLabel", () => {
  it("maps system and missing actors to System", () => {
    expect(ticketEventActorLabel({ actor: { kind: "system" } }, t)).toBe(
      "System",
    );
    expect(ticketEventActorLabel({ actor: { kind: "unknown" } }, t)).toBe(
      "Unknown actor",
    );
  });

  it("keeps the resolved deleted label and the display name", () => {
    expect(ticketEventActorLabel({ actor: { kind: "deleted" } }, t)).toBe(
      "Deleted User",
    );
    expect(
      ticketEventActorLabel(
        { actor: { kind: "user", name: "Ada Lovelace" } },
        t,
      ),
    ).toBe("Ada Lovelace");
  });
});

describe("describeAuditLogAction", () => {
  it.each([
    ["invitation.created", "Invited a member"],
    ["invitation.regenerated", "Resent an invitation"],
    ["invitation.accepted", "Accepted an invitation"],
    ["invitation.revoked", "Revoked an invitation"],
    ["membership.removed", "Removed a member"],
    ["membership.suspended", "Suspended a member"],
    ["membership.reactivated", "Reactivated a member"],
    ["membership.role_changed", "Changed a member's role"],
    ["membership.account_deleted", "Deleted their account"],
  ])("labels %s as %s", (eventType, label) => {
    expect(describeAuditLogAction(eventType, t)).toBe(label);
    expect(auditEventActionKey(eventType)).toBe(
      `Audit.Events.${eventType
        .split(".")
        .map((part, index) =>
          index === 0
            ? part
            : part.replace(/(^|_)(\w)/g, (_, __, char: string) =>
                char.toUpperCase(),
              ),
        )
        .join("")}.action`,
    );
  });

  it("falls back for unknown membership and other event types", () => {
    expect(describeAuditLogAction("membership.transferred", t)).toBe(
      "Changed a membership",
    );
    expect(describeAuditLogAction("organization.created", t)).toBe(
      "Changed the organisation",
    );
    expect(auditEventActionKey("membership.transferred")).toBe(
      "Audit.Events.unknownMembership.action",
    );
    expect(auditEventActionKey("organization.created")).toBe(
      "Audit.Events.unknownOther.action",
    );
    // A historical code is never rendered as itself.
    expect(describeAuditLogAction("membership.transferred", t)).not.toContain(
      "membership.transferred",
    );
  });

  it("maps every known event to an explicit empty phrase", () => {
    expect(auditEventEmptyKey("invitation.created")).toBe(
      "Audit.Events.invitationCreated.empty",
    );
    expect(auditEventEmptyKey("membership.account_deleted")).toBe(
      "Audit.Events.membershipAccountDeleted.empty",
    );
    expect(auditEventEmptyKey("membership.transferred")).toBe(
      "Audit.Events.unknownMembership.empty",
    );
    expect(auditEventEmptyKey("organization.created")).toBe(
      "Audit.Events.unknownOther.empty",
    );
  });
});

describe("auditLogTargetKind", () => {
  it("splits invitation events from membership events", () => {
    expect(auditLogTargetKind("invitation.created")).toBe("invitation");
    expect(auditLogTargetKind("membership.removed")).toBe("membership");
    expect(auditLogTargetKind("organization.created")).toBe("membership");
  });
});

describe("describeAuditLogTarget", () => {
  function targetLabel(
    eventType: string,
    payload: Record<string, unknown> | null | undefined,
    resolvedTarget?: { name: string | null; deleted: boolean } | null,
  ): string {
    return describeAuditLogTarget(
      resolveAuditLogTarget(eventType, payload, resolvedTarget),
      t,
    );
  }

  it("returns structured fields with no pre-rendered English", () => {
    expect(resolveAuditLogTarget("invitation.created", {})).toEqual({
      kind: "invitation",
      email: null,
      role: null,
    });
    expect(
      resolveAuditLogTarget("membership.removed", { displayName: "Ada" }),
    ).toEqual({
      kind: "membership",
      name: "Ada",
      email: null,
      deleted: false,
    });
  });

  it("renders an invitation email with its role label", () => {
    expect(
      targetLabel("invitation.created", {
        email: "ada@example.test",
        role: "agent",
      }),
    ).toBe("ada@example.test · Agent");
    expect(
      targetLabel("invitation.revoked", {
        email: "ada@example.test",
        role: "customer",
      }),
    ).toBe("ada@example.test · Customer");
  });

  it("falls back to the email, then the role, then the invitation label", () => {
    expect(
      targetLabel("invitation.created", {
        email: "ada@example.test",
      }),
    ).toBe("ada@example.test");
    expect(targetLabel("invitation.created", { role: "admin" })).toBe("Admin");
    expect(targetLabel("invitation.created", {})).toBe("Invitation");
  });

  it("renders a membership display name, then email, then the member label", () => {
    expect(targetLabel("membership.removed", { displayName: "Ada" })).toBe(
      "Ada",
    );
    expect(
      targetLabel("membership.suspended", {
        email: "ada@example.test",
      }),
    ).toBe("ada@example.test");
    expect(targetLabel("membership.reactivated", {})).toBe("Member");
    expect(
      targetLabel("membership.account_deleted", {
        displayName: "Deleted User",
      }),
    ).toBe("Deleted User");
  });

  it("prefers a resolved membership target name over the payload snapshot", () => {
    expect(
      targetLabel(
        "membership.removed",
        { displayName: "Old Snapshot" },
        { name: "Ada Lovelace", deleted: false },
      ),
    ).toBe("Ada Lovelace");
    expect(
      targetLabel(
        "membership.removed",
        { displayName: "Old Snapshot" },
        { name: null, deleted: true },
      ),
    ).toBe("Deleted User");
  });

  it("falls back to the payload when no membership target resolves", () => {
    expect(
      targetLabel(
        "membership.suspended",
        { displayName: "Old Snapshot" },
        null,
      ),
    ).toBe("Old Snapshot");
    expect(
      targetLabel(
        "membership.suspended",
        { email: "ada@example.test" },
        undefined,
      ),
    ).toBe("ada@example.test");
  });

  it("keeps invitation labels payload-derived even with a resolved name", () => {
    expect(
      targetLabel(
        "invitation.created",
        { email: "ada@example.test", role: "agent" },
        { name: "Ada Lovelace", deleted: false },
      ),
    ).toBe("ada@example.test · Agent");
  });

  it("tolerates null, arrays and wrong types", () => {
    const malformed = [
      null,
      [],
      ["ada@example.test"],
      { email: 42, role: { label: "Agent" } },
      { displayName: ["Ada"] },
    ] as unknown as Record<string, unknown>[];

    for (const payload of malformed) {
      const target = targetLabel("invitation.created", payload);
      expect(target).toBe("Invitation");
      expect(target).not.toContain("undefined");
      expect(target).not.toContain("[object");
    }
    for (const payload of malformed) {
      expect(targetLabel("membership.removed", payload)).toBe("Member");
    }
  });

  it("uses a raw unknown role string as its own label", () => {
    expect(
      targetLabel("invitation.created", {
        email: "ada@example.test",
        role: "wizard",
      }),
    ).toBe("ada@example.test · wizard");
  });
});

describe("describeAuditLogEmptyReason", () => {
  function emptyReason(filters: AuditLogFilters, actorName?: string): string {
    return describeAuditLogEmptyReason(
      filters,
      actorName === undefined ? undefined : { kind: "user", name: actorName },
      t,
    );
  }

  it("matches the FLOWS actor+type example exactly", () => {
    expect(
      emptyReason(
        { ...DEFAULTS, type: "membership.removed", actor: "actor-id" },
        "Tom Okafor",
      ),
    ).toBe(
      "Tom Okafor has not removed a member. Clear the filters to see every event.",
    );
  });

  it("falls back to Unknown actor when the option is missing", () => {
    expect(
      emptyReason(
        { ...DEFAULTS, type: "membership.removed", actor: "actor-id" },
        undefined,
      ),
    ).toBe(
      "Unknown actor has not removed a member. Clear the filters to see every event.",
    );
  });

  it("uses the deleted actor label without comparing a stored name", () => {
    expect(
      describeAuditLogEmptyReason(
        { ...DEFAULTS, actor: "actor-id" },
        { kind: "deleted" },
        t,
      ),
    ).toBe(
      "Deleted User has no matching events. Clear the filters to see every event.",
    );
  });

  it("uses the actor-only sentence", () => {
    expect(
      emptyReason({ ...DEFAULTS, actor: "actor-id", page: 3 }, "Tom Okafor"),
    ).toBe(
      "Tom Okafor has no matching events. Clear the filters to see every event.",
    );
  });

  it("uses the type-only sentences with and without a period", () => {
    for (const range of ["24h", "7d", "30d"] as const) {
      expect(
        emptyReason(
          { ...DEFAULTS, type: "membership.removed", range },
          undefined,
        ),
      ).toBe(
        "No one has removed a member in this period. Clear the filters to see every event.",
      );
    }
    expect(
      emptyReason(
        { ...DEFAULTS, type: "membership.removed", range: "all" },
        undefined,
      ),
    ).toBe(
      "No one has removed a member. Clear the filters to see every event.",
    );
  });

  it("uses the generic sentence with no type or actor", () => {
    expect(emptyReason(DEFAULTS, undefined)).toBe(
      "No events match these filters. Clear the filters to see every event.",
    );
    expect(emptyReason({ ...DEFAULTS, range: "7d", page: 2 }, "Ada")).toBe(
      "No events match these filters. Clear the filters to see every event.",
    );
  });

  it("uses the lowercase phrase for every known event type", () => {
    const phrases: Record<string, string> = {
      "invitation.created": "invited a member",
      "invitation.regenerated": "resent an invitation",
      "invitation.accepted": "accepted an invitation",
      "invitation.revoked": "revoked an invitation",
      "membership.removed": "removed a member",
      "membership.suspended": "suspended a member",
      "membership.reactivated": "reactivated a member",
      "membership.role_changed": "changed a member's role",
      "membership.account_deleted": "deleted their account",
    };
    for (const [type, phrase] of Object.entries(phrases)) {
      expect(
        emptyReason(
          { ...DEFAULTS, type: type as AuditLogFilters["type"] },
          undefined,
        ),
      ).toBe(`No one has ${phrase}. Clear the filters to see every event.`);
    }
  });

  it("uses the generic phrases for unknown membership and other types", () => {
    expect(
      emptyReason(
        {
          ...DEFAULTS,
          type: "membership.transferred" as AuditLogFilters["type"],
        },
        undefined,
      ),
    ).toBe(
      "No one has changed a membership. Clear the filters to see every event.",
    );
    expect(
      emptyReason(
        {
          ...DEFAULTS,
          type: "organization.created" as AuditLogFilters["type"],
        },
        undefined,
      ),
    ).toBe(
      "No one has changed the organisation. Clear the filters to see every event.",
    );
  });

  it("resolves the Arabic sentence from the catalog and isolates the actor", () => {
    const ar = createTestTranslator("ar-u-ca-gregory-nu-latn");
    expect(
      describeAuditLogEmptyReason(
        { ...DEFAULTS, type: "membership.removed", actor: "actor-id" },
        { kind: "user", name: "Tom Okafor" },
        ar,
        true,
      ),
    ).toBe(
      ar("Audit.emptyReason.actorAndType", {
        actor: `\u2068Tom Okafor\u2069`,
        event: ar("Audit.Events.membershipRemoved.empty"),
        suffix: ar("Audit.emptyReason.suffix"),
      }),
    );
  });
});
