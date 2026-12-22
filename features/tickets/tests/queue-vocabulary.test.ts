import { describe, expect, it } from "vitest";
import type { MessageKey } from "@/lib/i18n/message-key";
import { createTestTranslator } from "@/tests/support/i18n";
import {
  QUEUE_PRIORITY_KEYS,
  QUEUE_STATUS_KEYS,
} from "../components/queue-labels";
import {
  TICKET_PRIORITIES,
  TICKET_STATUSES,
  type TicketPriority,
  type TicketStatus,
} from "../schemas";

const ARABIC = "ar-u-ca-gregory-nu-latn";
const en = createTestTranslator("en-GB");
const ar = createTestTranslator(ARABIC);

function message(
  translator: ReturnType<typeof createTestTranslator>,
  key: string,
  values?: Record<string, string | number | Date>,
): string {
  return translator(key as MessageKey, values);
}

// The staff queue moved its vocabulary into the catalog. The legacy English
// maps were retired in slice 11, so their exact wording is pinned here: the
// catalog must keep the historical English byte-identical.
const ENGLISH_STATUS: Record<TicketStatus, string> = {
  open: "Open",
  in_progress: "In progress",
  waiting_for_customer: "Waiting for customer",
  resolved: "Resolved",
  closed: "Closed",
};

const ENGLISH_PRIORITY: Record<TicketPriority, string> = {
  low: "Low",
  normal: "Normal",
  high: "High",
  urgent: "Urgent",
};

describe("staff queue vocabulary", () => {
  it("keeps English staff labels at their historical wording", () => {
    for (const status of TICKET_STATUSES) {
      expect(message(en, QUEUE_STATUS_KEYS[status])).toBe(
        ENGLISH_STATUS[status],
      );
    }
    for (const priority of TICKET_PRIORITIES) {
      expect(message(en, QUEUE_PRIORITY_KEYS[priority])).toBe(
        ENGLISH_PRIORITY[priority],
      );
    }
  });

  it("translates every staff label into Arabic", () => {
    for (const status of TICKET_STATUSES) {
      const key = QUEUE_STATUS_KEYS[status];
      expect(message(ar, key)).not.toBe(message(en, key));
      expect(message(ar, key).trim().length).toBeGreaterThan(0);
    }
    for (const priority of TICKET_PRIORITIES) {
      const key = QUEUE_PRIORITY_KEYS[priority];
      expect(message(ar, key)).not.toBe(message(en, key));
      expect(message(ar, key).trim().length).toBeGreaterThan(0);
    }
  });

  it("keeps the ticket vocabulary separate from the customer request vocabulary", () => {
    // The glossary makes a ticket feminine and a request masculine, so the
    // shared English words must not share one Arabic adjective set.
    expect(message(ar, "Tickets.queueStatus.open")).not.toBe(
      message(ar, "Tickets.requestStatus.open"),
    );
    expect(message(ar, "Tickets.queueStatus.closed")).not.toBe(
      message(ar, "Tickets.requestStatus.closed"),
    );
    expect(message(ar, "Tickets.queueStatus.waiting_for_customer")).not.toBe(
      message(ar, "Tickets.requestStatus.waiting_for_customer"),
    );
  });

  it("renders the queue count through Arabic plural categories", () => {
    const counts = [0, 1, 2, 3, 11, 100].map((count) =>
      message(ar, "Tickets.queue.count", { count }),
    );

    for (const rendered of counts) {
      expect(rendered.trim().length).toBeGreaterThan(0);
      expect(rendered).not.toBe(
        message(en, "Tickets.queue.count", { count: 3 }),
      );
    }
    // Zero, one, two, few, many and other are distinct shapes in Arabic.
    expect(new Set(counts).size).toBe(counts.length);
  });
});
