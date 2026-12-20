import { describe, expect, it } from "vitest";
import { resolveMessage } from "@/lib/i18n/error-message";
import { TICKETS_MESSAGE_KEYS } from "@/features/tickets/messages";
import {
  buildQueueHref,
  createTicketInputSchema,
  hasActiveFilters,
  parseQueueSearchParams,
  parseTicketNumberParam,
  parseTicketNumberSearch,
  TICKET_DESCRIPTION_MAX,
  TICKET_NUMBER_MAX,
  TICKET_SUBJECT_MAX,
} from "@/features/tickets/schemas";
import { createTestTranslator } from "@/tests/support/i18n";

describe("queue search params", () => {
  it("falls back to the defaults when nothing is provided", () => {
    expect(parseQueueSearchParams(undefined)).toEqual({
      q: "",
      status: undefined,
      priority: undefined,
      assignee: undefined,
      page: 1,
    });
    expect(parseQueueSearchParams({})).toEqual({
      q: "",
      status: undefined,
      priority: undefined,
      assignee: undefined,
      page: 1,
    });
  });

  it("keeps valid filter and page values", () => {
    expect(
      parseQueueSearchParams({
        q: "  invoice  ",
        status: "in_progress",
        priority: "urgent",
        assignee: "unassigned",
        page: "3",
      }),
    ).toEqual({
      q: "invoice",
      status: "in_progress",
      priority: "urgent",
      assignee: "unassigned",
      page: 3,
    });
  });

  it("keeps a valid assignee uuid", () => {
    const assignee = "11111111-1111-4111-8111-111111111111";
    expect(parseQueueSearchParams({ assignee }).assignee).toBe(assignee);
  });

  it("treats a repeated single-valued filter as invalid", () => {
    expect(
      parseQueueSearchParams({ status: ["open", "closed"] }).status,
    ).toBeUndefined();
    expect(
      parseQueueSearchParams({ priority: ["low", "high"] }).priority,
    ).toBeUndefined();
  });

  it("falls back per field on invalid input instead of throwing", () => {
    expect(
      parseQueueSearchParams({
        q: ["a", "b"],
        status: "deleted",
        priority: "critical",
        assignee: "everyone",
        page: "not-a-number",
      }),
    ).toEqual({
      q: "",
      status: undefined,
      priority: undefined,
      assignee: undefined,
      page: 1,
    });
  });

  it("accepts the page cap and rejects a page below one or above it", () => {
    expect(parseQueueSearchParams({ page: "100000" }).page).toBe(100000);
    expect(parseQueueSearchParams({ page: "0" }).page).toBe(1);
    expect(parseQueueSearchParams({ page: "-4" }).page).toBe(1);
    expect(parseQueueSearchParams({ page: "100001" }).page).toBe(1);
    expect(parseQueueSearchParams({ page: "2.5" }).page).toBe(1);
  });

  it("knows whether a filter is active, ignoring the page number", () => {
    expect(hasActiveFilters(parseQueueSearchParams({ page: "2" }))).toBe(false);
    expect(hasActiveFilters(parseQueueSearchParams({ q: "x" }))).toBe(true);
    expect(hasActiveFilters(parseQueueSearchParams({ status: "open" }))).toBe(
      true,
    );
    expect(hasActiveFilters(parseQueueSearchParams({ priority: "low" }))).toBe(
      true,
    );
    expect(
      hasActiveFilters(parseQueueSearchParams({ assignee: "unassigned" })),
    ).toBe(true);
  });

  it("builds a canonical href and omits the default page", () => {
    const base = parseQueueSearchParams({});
    expect(buildQueueHref("acme", base)).toBe("/o/acme/tickets");
    expect(buildQueueHref("acme", { ...base, page: 1 })).toBe(
      "/o/acme/tickets",
    );
    expect(
      buildQueueHref("acme", {
        ...base,
        q: "two words",
        status: "open",
        page: 2,
      }),
    ).toBe("/o/acme/tickets?q=two+words&status=open&page=2");
  });

  it("keeps every filter in a stable order and encodes reserved characters", () => {
    expect(
      buildQueueHref("acme", {
        q: "a&b=c #d",
        status: "waiting_for_customer",
        priority: "urgent",
        assignee: "11111111-1111-4111-8111-111111111111",
        page: 4,
      }),
    ).toBe(
      "/o/acme/tickets?q=a%26b%3Dc+%23d&status=waiting_for_customer&priority=urgent&assignee=11111111-1111-4111-8111-111111111111&page=4",
    );
  });
});

describe("ticket number parsing", () => {
  it("accepts the int4 range for a URL segment and normalises leading zeros", () => {
    expect(parseTicketNumberParam("1")).toBe(1);
    expect(parseTicketNumberParam("0001")).toBe(1);
    expect(parseTicketNumberParam("2147483647")).toBe(TICKET_NUMBER_MAX);
  });

  it("rejects a URL segment outside 1..int4 max or not made of digits", () => {
    for (const value of [
      "0",
      "2147483648",
      "3000000000",
      "9007199254740991",
      "9007199254740992",
      "1".repeat(200),
      "TCK-7",
      "tck-7",
      "",
      "-1",
      "1.5",
    ]) {
      expect(parseTicketNumberParam(value)).toBeNull();
    }
  });

  it("treats only an in-range ticket number search as numeric", () => {
    expect(parseTicketNumberSearch("2147483647")).toBe(TICKET_NUMBER_MAX);
    expect(parseTicketNumberSearch("tck-2147483647")).toBe(TICKET_NUMBER_MAX);
    expect(parseTicketNumberSearch("TCK-2147483647")).toBe(TICKET_NUMBER_MAX);
    expect(parseTicketNumberSearch("0002")).toBe(2);
  });

  it("falls back to a subject term for an out-of-range or non-numeric search", () => {
    for (const q of [
      "2147483648",
      "TCK-2147483648",
      "9007199254740991",
      "1".repeat(200),
      "0",
      "refund",
    ]) {
      expect(parseTicketNumberSearch(q)).toBeNull();
    }
  });
});

const IDEMPOTENCY_KEY = "11111111-1111-4111-8111-111111111111";

function parseCreateTicket(overrides: Record<string, unknown> = {}) {
  return createTicketInputSchema.safeParse({
    subject: "The invoice is wrong",
    description: "Please correct the amount on the last invoice.",
    idempotencyKey: IDEMPOTENCY_KEY,
    ...overrides,
  });
}

describe("create ticket input", () => {
  it("trims the subject and description", () => {
    const parsed = parseCreateTicket({
      subject: "  Invoice  ",
      description: "  The amount is wrong.  ",
    });

    expect(parsed.success).toBe(true);
    if (!parsed.success) {
      throw new Error("expected valid input");
    }
    expect(parsed.data).toEqual({
      subject: "Invoice",
      description: "The amount is wrong.",
      idempotencyKey: IDEMPOTENCY_KEY,
    });
  });

  it("rejects blank and whitespace-only fields with stable validation codes", () => {
    for (const subject of ["", "   "]) {
      const parsed = parseCreateTicket({ subject });
      expect(parsed.success).toBe(false);
      if (parsed.success) {
        throw new Error("expected an invalid subject");
      }
      expect(parsed.error.issues[0]?.message).toBe("subject_required");
    }

    for (const description of ["", "   "]) {
      const parsed = parseCreateTicket({ description });
      expect(parsed.success).toBe(false);
      if (parsed.success) {
        throw new Error("expected an invalid description");
      }
      expect(parsed.error.issues[0]?.message).toBe("description_required");
    }
  });

  it("accepts the maximum lengths and rejects one character more", () => {
    expect(
      parseCreateTicket({ subject: "a".repeat(TICKET_SUBJECT_MAX) }).success,
    ).toBe(true);
    expect(
      parseCreateTicket({ description: "a".repeat(TICKET_DESCRIPTION_MAX) })
        .success,
    ).toBe(true);

    const longSubject = parseCreateTicket({
      subject: "a".repeat(TICKET_SUBJECT_MAX + 1),
    });
    expect(longSubject.success).toBe(false);
    if (longSubject.success) {
      throw new Error("expected an oversized subject");
    }
    expect(longSubject.error.issues[0]?.message).toBe("subject_too_long");

    const longDescription = parseCreateTicket({
      description: "a".repeat(TICKET_DESCRIPTION_MAX + 1),
    });
    expect(longDescription.success).toBe(false);
    if (longDescription.success) {
      throw new Error("expected an oversized description");
    }
    expect(longDescription.error.issues[0]?.message).toBe(
      "description_too_long",
    );
  });

  it("resolves the stable validation codes to the locked English", () => {
    const t = createTestTranslator("en-GB");

    expect(resolveMessage(t, TICKETS_MESSAGE_KEYS, "subject_required")).toBe(
      "Enter a subject.",
    );
    expect(resolveMessage(t, TICKETS_MESSAGE_KEYS, "subject_too_long")).toBe(
      "Keep the subject to 200 characters or fewer.",
    );
    expect(
      resolveMessage(t, TICKETS_MESSAGE_KEYS, "description_required"),
    ).toBe("Enter a description.");
    expect(
      resolveMessage(t, TICKETS_MESSAGE_KEYS, "description_too_long"),
    ).toBe("Keep the description to 10,000 characters or fewer.");
  });

  it("requires a UUID idempotencyKey without coercing the fields", () => {
    for (const idempotencyKey of ["", "not-a-uuid", 42]) {
      expect(parseCreateTicket({ idempotencyKey }).success).toBe(false);
    }

    expect(parseCreateTicket({ subject: 42 }).success).toBe(false);
    expect(parseCreateTicket({ description: null }).success).toBe(false);
  });
});
