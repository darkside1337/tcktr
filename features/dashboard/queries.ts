import "server-only";
import type { VerifiedClaims } from "../../lib/db/with-user-transaction";
import type { QueueTicket } from "../tickets/queries";
import type { DashboardCounts } from "./domain";

export type DashboardQueues = {
  assigned: QueueTicket[];
  unassigned: QueueTicket[];
};

export type DashboardSnapshot = {
  counts: DashboardCounts;
  queues: DashboardQueues;
  revision: string;
  updatedAt: string; // ISO page-read time displayed as "Updated HH:MM"
};

export type TicketCountsRevision = {
  revision: string;
  updatedAt: string; // ISO page-read time for initial P-08 prop
};

export async function getDashboardSnapshotForClaims(
  verifiedClaims: VerifiedClaims | null,
  organizationId: string,
): Promise<DashboardSnapshot | null> {
  void verifiedClaims;
  void organizationId;
  throw new Error("not implemented");
}

export async function getTicketCountsRevisionForClaims(
  verifiedClaims: VerifiedClaims | null,
  organizationId: string,
): Promise<TicketCountsRevision | null> {
  void verifiedClaims;
  void organizationId;
  throw new Error("not implemented");
}
