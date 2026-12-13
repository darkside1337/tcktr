import type { VerifiedClaims } from "../../lib/db/with-user-transaction";
import type { ReplyInput } from "./schemas";
import type { ThreadMessage } from "./queries";

export type PostedReply = { message: ThreadMessage; reopened: boolean };

export async function createReply(
  verifiedClaims: VerifiedClaims | null,
  organizationId: string,
  ticketId: string,
  input: ReplyInput,
): Promise<PostedReply> {
  throw new Error("not implemented");
}
