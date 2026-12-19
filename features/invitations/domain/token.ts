import { createHash, randomBytes } from "node:crypto";
import { invitationTokenSchema } from "@/features/invitations/schemas";

// Token generation and hashing live on the server. This module deliberately
// has no `server-only` marker because the Playwright seed fixture imports the
// hash helper; a Client Component importing it would pull `node:crypto` into
// the browser bundle, so tests/token-boundary.test.ts scans client entry points.

export const INVITATION_TOKEN_BYTES = 32;

export function generateInvitationToken(): string {
  const token = randomBytes(INVITATION_TOKEN_BYTES).toString("base64url");

  if (!invitationTokenSchema.safeParse(token).success) {
    // 32 bytes always encode to 43 unpadded base64url characters; a failure
    // means the encoder changed, not that the caller supplied bad input.
    throw new Error("generated invitation token is not base64url");
  }

  return token;
}

export function hashInvitationToken(token: string): string {
  return createHash("sha256").update(token, "utf8").digest("hex");
}
