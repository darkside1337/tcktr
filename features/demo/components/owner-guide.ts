import "server-only";

import { listTicketEvents } from "@/features/audit/queries";
import { listThreadMessages } from "@/features/conversations/queries";
import { DEMO_MISSION_TICKET } from "@/features/demo/domain";
import {
  getStaffTicketDetail,
  type StaffTicketDetail,
} from "@/features/tickets/queries";
import { hasOwnerMissionEvidence } from "./guide-state";

export async function loadOwnerMissionEvidence(
  claims: Parameters<typeof getStaffTicketDetail>[0],
  organizationId: string,
): Promise<boolean> {
  try {
    const ticket: StaffTicketDetail | null = await getStaffTicketDetail(
      claims,
      organizationId,
      DEMO_MISSION_TICKET.number,
    );
    if (!ticket) {
      return false;
    }
    const [page, events] = await Promise.all([
      listThreadMessages(claims, organizationId, ticket.id),
      listTicketEvents(claims, organizationId, ticket.id),
    ]);
    return hasOwnerMissionEvidence(page.messages, events);
  } catch {
    return false;
  }
}
