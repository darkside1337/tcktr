import { beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({
  calls: [] as string[],
  transactions: 0,
  active: true,
  revision: "7",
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

        if (text.includes("is_active_staff")) {
          return [{ active: state.active }];
        }
        if (text.includes("ticket_revision")) {
          return [{ revision: state.active ? state.revision : null }];
        }
        if (text.includes("count(*)::text")) {
          return [
            {
              total: "1",
              open: "1",
              in_progress: "0",
              waiting_for_customer: "0",
              resolved: "0",
              closed: "0",
              low: "0",
              normal: "1",
              high: "0",
              urgent: "0",
              assigned_to_viewer: "0",
              unassigned: "1",
            },
          ];
        }
        return [];
      },
    });
  },
}));

import {
  getDashboardSnapshotForClaims,
  getTicketCountsRevisionForClaims,
} from "@/features/dashboard/queries";

const claims = { sub: "11111111-1111-1111-1111-111111111111", claims: {} };
const organizationId = "22222222-2222-2222-2222-222222222222";

beforeEach(() => {
  state.calls.length = 0;
  state.transactions = 0;
  state.active = true;
  state.revision = "7";
});

describe("dashboard read order", () => {
  it("reads the revision counter before the counts aggregate in one transaction", async () => {
    await getDashboardSnapshotForClaims(claims, organizationId);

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
  });

  it("keeps the probe and the snapshot revision equal when the counter is unchanged", async () => {
    const snapshot = await getDashboardSnapshotForClaims(
      claims,
      organizationId,
    );
    const probe = await getTicketCountsRevisionForClaims(
      claims,
      organizationId,
    );

    expect(probe!.revision).toBe(snapshot!.revision);
  });

  it("reports a different probe revision after a write", async () => {
    const snapshot = await getDashboardSnapshotForClaims(
      claims,
      organizationId,
    );
    state.revision = "8";
    const probe = await getTicketCountsRevisionForClaims(
      claims,
      organizationId,
    );

    expect(probe!.revision).not.toBe(snapshot!.revision);
  });

  it("reads only the revision counter for the freshness probe, never the aggregate", async () => {
    await getTicketCountsRevisionForClaims(claims, organizationId);

    expect(state.calls.some((text) => text.includes("ticket_revision"))).toBe(
      true,
    );
    expect(state.calls.some((text) => text.includes("count(*)::text"))).toBe(
      false,
    );
    expect(
      state.calls.some((text) => text.includes("from public.tickets")),
    ).toBe(false);
  });
});
