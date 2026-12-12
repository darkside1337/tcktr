import type { VerifiedClaims } from "../../lib/db/with-user-transaction";

export type PublicMessage = {
  id: string;
  body: string;
  createdAt: string;
  author: { displayName: string; isDeleted: boolean };
};

export async function listPublicMessages(
  _claims: VerifiedClaims | null,
  _organizationId: string,
  _ticketId: string,
): Promise<PublicMessage[]> {
  throw new Error("S-03 stub");
}
