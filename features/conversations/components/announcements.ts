import { QUEUE_STATUS_KEYS } from "@/features/tickets/components/queue-labels";
import type { TicketStatus } from "@/features/tickets/schemas";
import type { MessageTranslator } from "@/lib/i18n/error-message";

export function statusChangedAnnouncement(
  t: MessageTranslator,
  status: TicketStatus,
): string {
  return t("Conversations.staff.controls.statusChanged", {
    status: t(QUEUE_STATUS_KEYS[status]),
  });
}
