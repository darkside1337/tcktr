import type {
  DbTransaction,
  VerifiedClaims,
} from "../../lib/db/with-user-transaction";
import type { CreateTicketInput } from "./schemas";

export type CreatedTicket = {
  id: string;
  number: number;
  subject: string;
  status: "open";
  createdAt: Date;
};

export type TicketInsertInput = {
  organizationId: string;
  customerUserId: string;
  subject: string;
  description: string;
  idempotencyKey: string;
};

export async function createTicket(
  _claims: VerifiedClaims | null,
  _organizationId: string,
  _input: CreateTicketInput,
): Promise<CreatedTicket> {
  throw new Error("S-03 stub");
}

export async function insertTicketWithInitialMessage(
  _tx: DbTransaction,
  _input: TicketInsertInput,
): Promise<CreatedTicket> {
  throw new Error("S-03 stub");
}
