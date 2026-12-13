import { describe, expect, it } from "vitest";
import { nextCustomerReplyStatus } from "../domain/transitions";
import { TICKET_STATUSES } from "../schemas";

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
