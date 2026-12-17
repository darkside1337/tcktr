import "server-only";
import type { VerifiedClaims } from "../../lib/db/with-user-transaction";
import type { DeleteAccountInput, UpdateProfileInput } from "./schemas";

export type UpdatedProfile = { displayName: string };
export type AvatarUploadResult = { avatarUrl: string };
export type DeleteAccountResult =
  | { status: "deleted" }
  | { status: "owner_blocked"; organizationNames: string[] };

// ValidationError("displayName") on schema failure; UnauthenticatedError/NotFoundError/ForbiddenError as documented in P1.
export async function updateOwnProfile(
  verifiedClaims: VerifiedClaims | null,
  input: UpdateProfileInput,
): Promise<UpdatedProfile> {
  void verifiedClaims;
  void input;
  throw new Error("not implemented");
}

// Validates size/type/magic bytes (ValidationError), uploads through lib/storage, updates own non-deleted profile.
export async function uploadOwnAvatar(
  verifiedClaims: VerifiedClaims | null,
  file: File,
): Promise<AvatarUploadResult> {
  void verifiedClaims;
  void file;
  throw new Error("not implemented");
}
export async function removeOwnAvatar(
  verifiedClaims: VerifiedClaims | null,
): Promise<void> {
  void verifiedClaims;
  throw new Error("not implemented");
}

// verifiedEmail comes only from requireUser() in the action; exact mismatch is ValidationError("confirmation").
// Owner block returns { status: "owner_blocked", organizationNames } with no auth deletion; success runs P-7 then
// deleteAuthUser (mutation owns auth deletion; not-found auth user is success), throwing on auth-delete failure.
export async function deleteOwnAccount(
  verifiedClaims: VerifiedClaims | null,
  input: DeleteAccountInput,
  verifiedEmail: string,
): Promise<DeleteAccountResult> {
  void verifiedClaims;
  void input;
  void verifiedEmail;
  throw new Error("not implemented");
}
