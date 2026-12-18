import type { TicketPriority, TicketStatus } from "../tickets/schemas";

export const DASHBOARD_PREVIEW_LIMIT = 6;

export type DashboardCounts = {
  total: number;
  byStatus: Record<TicketStatus, number>;
  byPriority: Record<TicketPriority, number>;
  assignedToViewer: number;
  unassigned: number;
};

export type DashboardRevisionInput = DashboardCounts & {
  // Internal aggregate token (sum(version):max(updated_at)) so any ticket
  // mutation changes the revision without a schema change.
  changeToken: string;
};

// Deterministic canonical string over every count field and the change token;
// used by snapshot, queue freshness and action. Same input => same revision.
export function dashboardRevision(input: DashboardRevisionInput): string {
  void input;
  throw new Error("not implemented");
}

// False for null/undefined/equal; true only for a different non-null revision.
export function isCountsRevisionStale(
  current: string,
  checked: string | null | undefined,
): boolean {
  void current;
  void checked;
  throw new Error("not implemented");
}

// Formats an ISO timestamp as UTC HH:MM (e.g. "09:41") for "Updated 09:41";
// dateTime keeps the full ISO value.
export function formatCountsUpdatedAt(iso: string): string {
  void iso;
  throw new Error("not implemented");
}
