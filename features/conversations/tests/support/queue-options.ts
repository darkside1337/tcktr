import {
  QUEUE_PRIORITY_KEYS,
  QUEUE_STATUS_KEYS,
} from "@/features/tickets/components/queue-labels";
import { nextStatusesForStaff } from "@/features/tickets/domain/transitions";
import {
  TICKET_PRIORITIES,
  TICKET_STATUSES,
  type TicketStatus,
} from "@/features/tickets/schemas";
import { createTestTranslator } from "@/tests/support/i18n";

// Independently derived from the key maps and the SPEC transition table, not
// from the production option builders, so the tests stay a separate witness.
const en = createTestTranslator("en-GB");

export function statusTileOptions(status: TicketStatus) {
  const allowed = new Set([status, ...nextStatusesForStaff(status)]);
  return TICKET_STATUSES.map((value) => ({
    value,
    label: en(QUEUE_STATUS_KEYS[value]),
    disabled: !allowed.has(value),
  }));
}

export const PRIORITY_OPTIONS = TICKET_PRIORITIES.map((value) => ({
  value,
  label: en(QUEUE_PRIORITY_KEYS[value]),
}));
