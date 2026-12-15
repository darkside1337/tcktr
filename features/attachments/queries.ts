import "server-only";
import type { VerifiedClaims } from "../../lib/db/with-user-transaction";

export type AttachmentDownload = {
  signedUrl: string;
  filename: string;
  contentType: string;
};

export async function getAttachmentDownload(
  _verifiedClaims: VerifiedClaims | null,
  _attachmentId: string,
): Promise<AttachmentDownload | null> {
  return null;
}
