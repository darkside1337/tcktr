import {
  TICKET_PRIORITIES,
  TICKET_STATUSES,
  type TicketPriority,
  type TicketStatus,
} from "../tickets/schemas";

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
  const status = TICKET_STATUSES.map(
    (value) => `${value}:${input.byStatus[value]}`,
  ).join(",");
  const priority = TICKET_PRIORITIES.map(
    (value) => `${value}:${input.byPriority[value]}`,
  ).join(",");

  return [
    `total:${input.total}`,
    `status:${status}`,
    `priority:${priority}`,
    `assigned:${input.assignedToViewer}`,
    `unassigned:${input.unassigned}`,
    `token:${input.changeToken}`,
  ].join("|");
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
