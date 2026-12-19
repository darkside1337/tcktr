import { describe, expect, it } from "vitest";
import {
  canTransitionStatus,
  nextCustomerReplyStatus,
  nextStatusesForStaff,
  TICKET_TRANSITIONS,
  type TransitionActor,
} from "@/features/tickets/domain/transitions";
import { TICKET_STATUSES, type TicketStatus } from "@/features/tickets/schemas";

const APPROVED_PAIRS: readonly [TicketStatus, TicketStatus][] = [
  ["open", "in_progress"],
  ["in_progress", "open"],
  ["open", "waiting_for_customer"],
  ["in_progress", "waiting_for_customer"],
  ["waiting_for_customer", "open"],
  ["open", "resolved"],
  ["in_progress", "resolved"],
  ["waiting_for_customer", "resolved"],
  ["resolved", "open"],
  ["resolved", "closed"],
  ["closed", "open"],
];

const CUSTOMER_REPLY_PAIRS: readonly [TicketStatus, TicketStatus][] = [
  ["waiting_for_customer", "open"],
  ["resolved", "open"],
];

function approved(from: TicketStatus, to: TicketStatus): boolean {
  return APPROVED_PAIRS.some(([a, b]) => a === from && b === to);
}

describe("TICKET_TRANSITIONS", () => {
  it("contains the complete approved staff transition table", () => {
    expect([...TICKET_TRANSITIONS]).toEqual(
      APPROVED_PAIRS.map(([from, to]) => ({
        from,
        to,
        staff: true,
        customerReply: CUSTOMER_REPLY_PAIRS.some(
          ([a, b]) => a === from && b === to,
        ),
      })),
    );
  });
});

describe("canTransitionStatus", () => {
  const actors: readonly TransitionActor[] = ["staff", "customer-reply"];

  it.each(
    TICKET_STATUSES.flatMap((from) =>
      TICKET_STATUSES.flatMap((to) =>
        actors.map(
          (actor) =>
            [from, to, actor] as [TicketStatus, TicketStatus, TransitionActor],
        ),
      ),
    ),
  )("%s -> %s as %s", (from, to, actor) => {
    const expected =
      actor === "staff"
        ? approved(from, to)
        : CUSTOMER_REPLY_PAIRS.some(([a, b]) => a === from && b === to);

    expect(canTransitionStatus(from, to, actor)).toBe(expected);
  });

  it("rejects every self pair for both actors", () => {
    for (const status of TICKET_STATUSES) {
      expect(canTransitionStatus(status, status, "staff")).toBe(false);
      expect(canTransitionStatus(status, status, "customer-reply")).toBe(false);
    }
  });

  it("allows staff reopen of closed but not customer reopen of closed", () => {
    expect(canTransitionStatus("closed", "open", "staff")).toBe(true);
    expect(canTransitionStatus("closed", "open", "customer-reply")).toBe(false);
  });

  it("allows customer reply reopen of resolved and waiting_for_customer only", () => {
    expect(canTransitionStatus("resolved", "open", "customer-reply")).toBe(
      true,
    );
    expect(
      canTransitionStatus("waiting_for_customer", "open", "customer-reply"),
    ).toBe(true);
    for (const from of TICKET_STATUSES) {
      for (const to of TICKET_STATUSES) {
        const isReopenPair =
          to === "open" &&
          (from === "waiting_for_customer" || from === "resolved");
        if (!isReopenPair) {
          expect(canTransitionStatus(from, to, "customer-reply")).toBe(false);
        }
      }
    }
  });
});

describe("nextStatusesForStaff", () => {
  it("returns the staff-allowed next statuses per status in table order", () => {
    const expected: Record<TicketStatus, TicketStatus[]> = {
      open: ["in_progress", "waiting_for_customer", "resolved"],
      in_progress: ["open", "waiting_for_customer", "resolved"],
      waiting_for_customer: ["open", "resolved"],
      resolved: ["open", "closed"],
      closed: ["open"],
    };

    for (const status of TICKET_STATUSES) {
      expect(nextStatusesForStaff(status)).toEqual(expected[status]);
      expect(nextStatusesForStaff(status)).not.toContain(status);
    }
  });
});

describe("nextCustomerReplyStatus", () => {
  it("reopens a waiting ticket and a resolved ticket", () => {
    expect(nextCustomerReplyStatus("waiting_for_customer")).toBe("open");
    expect(nextCustomerReplyStatus("resolved")).toBe("open");
  });

  it("leaves every other status unchanged", () => {
    expect(nextCustomerReplyStatus("open")).toBeNull();
    expect(nextCustomerReplyStatus("in_progress")).toBeNull();
    expect(nextCustomerReplyStatus("closed")).toBeNull();
  });

  it("covers every ticket status", () => {
    const transitions = TICKET_STATUSES.map((status) => [
      status,
      nextCustomerReplyStatus(status),
    ]);

    expect(transitions).toEqual([
      ["open", null],
      ["in_progress", null],
      ["waiting_for_customer", "open"],
      ["resolved", "open"],
      ["closed", null],
    ]);
  });
});
