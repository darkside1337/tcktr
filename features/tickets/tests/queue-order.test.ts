import { beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({
  calls: [] as string[],
  transactions: 0,
  revision: "7" as string | null,
  total: "5",
}));

// The SQL text of a Drizzle SQL object, enough to identify the statement.
function sqlText(query: unknown): string {
  const chunks = (query as { queryChunks?: unknown[] }).queryChunks ?? [];
  return chunks
    .map((chunk) => {
      if (typeof chunk === "object" && chunk !== null && "value" in chunk) {
        const value = (chunk as { value: unknown }).value;
        return Array.isArray(value) ? value.join("") : String(value);
      }
      return "?";
    })
    .join("");
}

vi.mock("@/lib/db/with-user-transaction", () => ({
  withUserTransaction: async (
    _claims: unknown,
    fn: (tx: unknown) => Promise<unknown>,
  ) => {
    state.transactions += 1;
    return fn({
      execute: async (query: unknown) => {
        const text = sqlText(query);
        state.calls.push(text);

        if (text.includes("ticket_revision")) {
          return [{ revision: state.revision }];
        }
        if (text.includes("count(*)::text")) {
          return [{ total: state.total }];
        }
        return [];
      },
    });
  },
}));

import { getStaffQueueSummaryForClaims } from "@/features/tickets/queries";
import { parseQueueSearchParams } from "@/features/tickets/schemas";

const claims = { sub: "11111111-1111-1111-1111-111111111111", claims: {} };
const organizationId = "22222222-2222-2222-2222-222222222222";

beforeEach(() => {
  state.calls.length = 0;
  state.transactions = 0;
  state.revision = "7";
  state.total = "5";
});

describe("staff queue summary read order", () => {
  it("reads the revision counter before the filtered count in one transaction", async () => {
    const result = await getStaffQueueSummaryForClaims(
      claims,
      organizationId,
      parseQueueSearchParams({ page: "2" }),
    );

    const revisionIndex = state.calls.findIndex((text) =>
      text.includes("ticket_revision"),
    );
    const aggregateIndex = state.calls.findIndex((text) =>
      text.includes("count(*)::text"),
    );

    expect(state.transactions).toBe(1);
    expect(revisionIndex).toBeGreaterThanOrEqual(0);
    expect(aggregateIndex).toBeGreaterThanOrEqual(0);
    expect(revisionIndex).toBeLessThan(aggregateIndex);
    expect(result.summary).toEqual({ total: 5, page: 2, pageCount: 1 });
    expect(result.revision).toEqual({
      revision: "revision:7",
      updatedAt: expect.any(String),
    });
  });

  it("keeps a null revision null while still returning the summary", async () => {
    state.revision = null;

    const result = await getStaffQueueSummaryForClaims(
      claims,
      organizationId,
      parseQueueSearchParams({}),
    );

    expect(result.summary).toEqual({ total: 5, page: 1, pageCount: 1 });
    expect(result.revision).toBeNull();
  });
});
