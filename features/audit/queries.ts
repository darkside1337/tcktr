import "server-only";
import type { VerifiedClaims } from "../../lib/db/with-user-transaction";
import type {
  OrganizationAuditLogActor,
  OrganizationAuditLogEntry,
  TicketHistoryEvent,
} from "./domain";
import type { AuditLogFilters } from "./schemas";

export type { OrganizationAuditLogActor, OrganizationAuditLogEntry };

export async function listTicketEvents(
  verifiedClaims: VerifiedClaims | null,
  organizationId: string,
  ticketId: string,
): Promise<TicketHistoryEvent[]> {
  throw new Error("not implemented");
}

export type OrganizationAuditLogPage = {
  entries: OrganizationAuditLogEntry[];
  total: number;
  page: number;
  pageCount: number;
  actors: OrganizationAuditLogActor[];
};

export async function listOrganizationAuditLog(
  verifiedClaims: VerifiedClaims | null,
  organizationId: string,
  filters: AuditLogFilters,
): Promise<OrganizationAuditLogPage> {
  throw new Error("not implemented");
}
