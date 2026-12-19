import {
  TICKET_PRIORITIES,
  TICKET_STATUSES,
  type TicketPriority,
  type TicketStatus,
} from "@/features/tickets/schemas";

export const DASHBOARD_PREVIEW_LIMIT = 6;

export type DashboardCounts = {
  total: number;
  byStatus: Record<TicketStatus, number>;
  byPriority: Record<TicketPriority, number>;
  assignedToViewer: number;
  unassigned: number;
};

export type DashboardRevisionInput = {
  // Organisation-wide ticket revision counter. It has no per-viewer dimension,
  // so the page snapshot and the freshness probe derive the same string.
  revision: string;
};

// Deterministic canonical string over the organisation revision; used by the
// snapshot, queue freshness and action. Same revision => same string.
export function dashboardRevision(input: DashboardRevisionInput): string {
  return `revision:${input.revision}`;
}

// False for null/undefined/equal; true only for a different non-null revision.
export function isCountsRevisionStale(
  current: string,
  checked: string | null | undefined,
): boolean {
  return checked !== null && checked !== undefined && checked !== current;
}

// Formats an ISO timestamp as UTC HH:MM (e.g. "09:41") for "Updated 09:41";
// dateTime keeps the full ISO value.
export function formatCountsUpdatedAt(iso: string): string {
  const date = new Date(iso);
  const hours = String(date.getUTCHours()).padStart(2, "0");
  const minutes = String(date.getUTCMinutes()).padStart(2, "0");

  return `${hours}:${minutes}`;
}
