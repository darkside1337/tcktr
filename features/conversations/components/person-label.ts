import type { StaffTicketDetail } from "@/features/tickets/queries";

// The avatar chip shows at most the first two words' initials, uppercased.
export function initials(name: string): string {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() ?? "")
    .join("");
}

// A deleted profile keeps its stored English name out of the UI: the
// structured flag selects the catalog's localized label instead.
export function personLabel(
  person: { displayName: string; isDeleted?: boolean },
  deletedLabel: string,
): string {
  return person.isDeleted ? deletedLabel : person.displayName;
}

// `name` stays null for a deleted or missing assignee so the caller only sets
// dir="auto" for real user text; `label` is what the UI renders.
export function assigneeDisplay(
  ticket: StaffTicketDetail,
  deletedLabel: string,
): { name: string | null; label: string | null } {
  if (!ticket.assignee) {
    return { name: null, label: null };
  }
  const label = personLabel(ticket.assignee, deletedLabel);
  return { name: ticket.assignee.isDeleted ? null : label, label };
}
